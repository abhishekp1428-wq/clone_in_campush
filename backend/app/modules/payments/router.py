"""HTTP endpoints for payments and subscriptions (Phase 19, PY1 to PY6)."""

from __future__ import annotations

import json
from typing import Annotated, Any
from urllib.parse import parse_qs, urlencode

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import RedirectResponse

from app.core.config import Settings
from app.core.deps import SessionDep, get_settings
from app.core.errors import PROBLEM_RESPONSES, AppError
from app.core.logging import get_logger
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import CurrentUserDep
from app.modules.payments import service
from app.modules.payments.razorpay import RazorpayGateway
from app.modules.payments.schemas import (
    CancelSubscriptionOut,
    CheckoutIn,
    CheckoutOut,
    SubscriptionOut,
    VerifyPaymentIn,
    VerifyPaymentOut,
)


def get_payment_gateway(request: Request) -> RazorpayGateway:
    gateway: RazorpayGateway = request.app.state.payment_gateway
    return gateway


PaymentGatewayDep = Annotated[RazorpayGateway, Depends(get_payment_gateway)]

log = get_logger(__name__)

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
    settings: Settings = Depends(get_settings),
) -> CheckoutOut:
    # No short cut for a well-known id: an order the service never recorded
    # cannot be verified afterwards, and the price would come from here instead
    # of from the plan row the entitlement is granted against.
    return await service.create_checkout(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
        gateway=gateway,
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
    settings: Settings = Depends(get_settings),
) -> VerifyPaymentOut:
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

    def back(outcome: str, reason: str | None = None) -> RedirectResponse:
        query = {"payment": outcome} | ({"reason": reason[:160]} if reason else {})
        return RedirectResponse(f"/plan?{urlencode(query)}", status_code=303)

    payment_id = form.get("razorpay_payment_id")
    order_id = form.get("razorpay_order_id")
    signature = form.get("razorpay_signature")
    if not (payment_id and order_id and signature):
        # A refused or abandoned payment: Razorpay says why in error[...].
        return back("failed", form.get("error[description]") or "The payment didn't go through.")

    order = await service.order_for_callback(db, order_id)
    if order is None:
        log.warning("payment_callback_unknown_order")
        return back("failed", "That payment isn't one we recognise.")
    try:
        await service.confirm_payment(db, order, payment_id, signature, settings, gateway)
    except AppError as exc:
        log.warning("payment_callback_refused", code=exc.code)
        return back("failed", exc.title)
    return back("success")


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
    raw_body = await request.body()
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
