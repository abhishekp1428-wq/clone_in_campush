"""HTTP endpoints for payments and subscriptions (Phase 19, PY1 to PY6)."""

from __future__ import annotations

import json
from typing import Annotated, Any, Literal
from urllib.parse import parse_qs, urlencode

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import RedirectResponse

from app.core.config import Settings
from app.core.deps import SessionDep, get_settings
from app.core.errors import PROBLEM_RESPONSES, AppError
from app.core.logging import get_logger
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import CurrentUserDep, RateLimiterDep
from app.modules.payments import service
from app.modules.payments.razorpay import RazorpayGateway
from app.modules.payments.schemas import (
    CancelSubscriptionOut,
    CheckoutIn,
    CheckoutOut,
    SubscriptionOut,
    SwapPackOut,
    VerifyPaymentIn,
    VerifyPaymentOut,
)


def get_payment_gateway(request: Request) -> RazorpayGateway:
    gateway: RazorpayGateway = request.app.state.payment_gateway
    return gateway


PaymentGatewayDep = Annotated[RazorpayGateway, Depends(get_payment_gateway)]

log = get_logger(__name__)

# Each checkout creates an order at Razorpay, and each confirmation asks Razorpay
# about a payment: generous for a student retrying, a wall for a script.
CHECKOUT_LIMIT = Limit("payment_checkout", max_hits=20, window_seconds=3600)
VERIFY_LIMIT = Limit("payment_verify", max_hits=40, window_seconds=3600)
# Razorpay's events are a few kilobytes; nothing larger is read before the
# signature is checked.
MAX_WEBHOOK_BYTES = 64 * 1024

# Why a payment came back unpaid, as one of a few codes the Plan page words
# itself. The redirect is a URL anyone can type or send, so it never carries
# text: a link that put "Your account is locked, call …" on our own page would
# be believed (SEC-029). Unknown codes read as the generic one.
FailureCode = Literal["cancelled", "declined", "unconfirmed", "unrecognised", "failed"]


def failure_code(form: dict[str, str]) -> FailureCode:
    """Razorpay's refusal, from its machine-readable fields, never its prose."""
    reason = form.get("error[reason]", "").lower()
    source = form.get("error[source]", "").lower()
    if "cancel" in reason:
        return "cancelled"
    if source == "bank" or "declin" in reason or "insufficient" in reason:
        return "declined"
    return "failed"


router = APIRouter(
    prefix="/payments",
    tags=["payments"],
    responses=PROBLEM_RESPONSES,
)


@router.post(
    "/checkout",
    response_model=CheckoutOut,
    summary="Create a Razorpay order or subscription for Checkout (PY1)",
    dependencies=[Depends(require_trusted_origin)],
)
async def create_checkout(
    body: CheckoutIn,
    current: CurrentUserDep,
    db: SessionDep,
    gateway: PaymentGatewayDep,
    limiter: RateLimiterDep,
    settings: Settings = Depends(get_settings),
) -> CheckoutOut:
    await limiter.hit(CHECKOUT_LIMIT, str(current.id))
    # No short cut for a well-known id: an order the service never recorded
    # cannot be verified afterwards, and the price would come from here instead
    # of from the plan row the entitlement is granted against.
    return await service.create_checkout(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
        gateway=gateway,
        email=current.email,
    )


@router.post(
    "/verify",
    response_model=VerifyPaymentOut,
    summary="Verify Checkout signature and grant entitlement (PY2)",
    dependencies=[Depends(require_trusted_origin)],
)
async def verify_payment(
    body: VerifyPaymentIn,
    current: CurrentUserDep,
    db: SessionDep,
    gateway: PaymentGatewayDep,
    limiter: RateLimiterDep,
    settings: Settings = Depends(get_settings),
) -> VerifyPaymentOut:
    await limiter.hit(VERIFY_LIMIT, str(current.id))
    return await service.verify_payment(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
        gateway=gateway,
    )


@router.post(
    "/callback",
    summary="Where Razorpay Checkout sends the student back after paying (PY2)",
    response_class=RedirectResponse,
    status_code=303,
    include_in_schema=False,
)
async def checkout_callback(
    request: Request,
    db: SessionDep,
    gateway: PaymentGatewayDep,
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """Checkout's redirect mode, used inside the Android app.

    In a WebView Checkout can't keep the student on the page while the bank
    does its part, so it walks them to the bank and back, then posts the signed
    result here as a form. The verdict comes from the same checks as /verify,
    and the student lands on their plan page either way, being told what
    happened. There is no Origin check: the post comes from Razorpay, and only
    a valid Razorpay signature can make it grant anything.
    """
    form = {key: values[0] for key, values in parse_qs((await request.body()).decode()).items()}

    def failed(code: FailureCode) -> RedirectResponse:
        return RedirectResponse(f"/plan?{urlencode({'payment': 'failed', 'reason': code})}", 303)

    payment_id = form.get("razorpay_payment_id")
    order_id = form.get("razorpay_order_id")
    signature = form.get("razorpay_signature")
    if not (payment_id and order_id and signature):
        # A refused or abandoned payment: Razorpay says why in error[...].
        return failed(failure_code(form))

    order = await service.order_for_callback(db, order_id)
    if order is None:
        log.warning("payment_callback_unknown_order")
        return failed("unrecognised")
    try:
        await service.confirm_payment(db, order, payment_id, signature, settings, gateway)
    except AppError as exc:
        log.warning("payment_callback_refused", error_code=exc.code)
        # Razorpay away is not a refusal: the webhook, or the reconciler after
        # it, delivers a payment that was really taken.
        return failed("unconfirmed" if exc.status >= 500 else "failed")
    # A pack says "swaps added", a plan "your plan is active": the page needs to know which.
    query = {"payment": "success"} | ({"bought": "swaps"} if order.pack_id else {})
    return RedirectResponse(f"/plan?{urlencode(query)}", status_code=303)


@router.post(
    "/webhook",
    summary="Inbound Razorpay webhook events (PY3)",
)
async def razorpay_webhook(
    request: Request,
    db: SessionDep,
    x_razorpay_signature: str | None = Header(default=None),
    x_razorpay_event_id: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_WEBHOOK_BYTES:
        raise AppError(413, "payload_too_large", "That event is too large.")
    raw_body = await request.body()
    if len(raw_body) > MAX_WEBHOOK_BYTES:
        raise AppError(413, "payload_too_large", "That event is too large.")
    payload: dict[str, Any]
    try:
        decoded = json.loads(raw_body.decode())
    except Exception:
        decoded = None
    payload = decoded if isinstance(decoded, dict) else {}
    return await service.handle_webhook(
        db=db,
        raw_body=raw_body,
        signature_header=x_razorpay_signature,
        event_id_header=x_razorpay_event_id,
        payload=payload,
        settings=settings,
    )


@router.get(
    "/swap-packs",
    response_model=list[SwapPackOut],
    summary="Add-on swaps a student can buy on top of any plan",
)
async def list_swap_packs(db: SessionDep) -> list[SwapPackOut]:
    return await service.swap_packs(db)


@router.get(
    "/subscription",
    response_model=SubscriptionOut,
    summary="Check active subscription status (PY4)",
    dependencies=[Depends(require_trusted_origin)],
)
async def get_subscription(
    current: CurrentUserDep,
    db: SessionDep,
) -> SubscriptionOut:
    return await service.get_subscription(db=db, user_id=current.id)


@router.post(
    "/subscription/cancel",
    response_model=CancelSubscriptionOut,
    summary="Cancel subscription at period end (PY6)",
    dependencies=[Depends(require_trusted_origin)],
)
async def cancel_subscription(
    current: CurrentUserDep,
    db: SessionDep,
) -> CancelSubscriptionOut:
    return await service.cancel_subscription(db=db, user_id=current.id)
