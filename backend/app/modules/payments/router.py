"""/v1/payments: buying, watching an order, history, Razorpay's webhook, and the
payment page's own three calls.

Two audiences, kept apart:

* The app (a signed-in student, from the app's origin): checkout, an order's
  status, history, a receipt again, the current plan, the swap packs.
* The payment page (no session; its link's token is the key, and only its own
  origin may call): ``/handoff/view``, ``/handoff/confirm``, ``/handoff/failed``.
  Caddy's payment host forwards these three paths and nothing else.
"""

from __future__ import annotations

import json
import uuid
from typing import Annotated, Any
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Header, Request

from app.core.config import Settings
from app.core.deps import SessionDep, get_settings
from app.core.errors import PROBLEM_RESPONSES, AppError, forbidden
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import CurrentUserDep, IpHashDep, RateLimiterDep, per_account
from app.modules.payments import service
from app.modules.payments.razorpay import RazorpayGateway
from app.modules.payments.schemas import (
    CheckoutIn,
    CheckoutOut,
    HandoffConfirmIn,
    HandoffFailedIn,
    HandoffIn,
    HandoffView,
    OrderStatusOut,
    PaymentRecordOut,
    SubscriptionOut,
    SwapPackOut,
)


def get_payment_gateway(request: Request) -> RazorpayGateway:
    gateway: RazorpayGateway = request.app.state.payment_gateway
    return gateway


PaymentGatewayDep = Annotated[RazorpayGateway, Depends(get_payment_gateway)]

# Each checkout creates an order at Razorpay: generous for a student retrying,
# a wall for a script.
CHECKOUT_LIMIT = per_account(Limit("payment_checkout", 20, 3600))
# The app asks every few seconds while the student pays (30 minutes at most).
STATUS_LIMIT = per_account(Limit("payment_status", 1200, 3600), fail_open=True)
READ_LIMIT = per_account(Limit("payment_read", 120, 60), fail_open=True)
RECEIPT_LIMIT = per_account(Limit("payment_receipt", 5, 86_400))
# Razorpay's events are a few kilobytes; nothing larger is read before the
# signature is checked.
MAX_WEBHOOK_BYTES = 64 * 1024


def per_network(limit: Limit) -> Any:
    """``limit`` per client network, for the payment page (it has no account)."""

    async def check(ip_hash: IpHashDep, limiter: RateLimiterDep) -> None:
        await limiter.hit(limit, ip_hash or "unknown")

    return Depends(check)


async def require_payment_page(request: Request) -> None:
    """The payment page's calls come from the payment page's origin, and only
    from there: the browser sends Origin with every POST, and no other page
    can make it say ours."""
    settings: Settings = request.app.state.settings
    origin = request.headers.get("origin")
    if (
        settings.app_env.value == "local"
        and origin
        and urlsplit(origin).hostname in ("localhost", "127.0.0.1")
    ):
        return  # local development: Vite may be on any port
    if origin != settings.payment_page_origin:
        raise forbidden("origin_not_allowed", "This request must come from the payment page.")


router = APIRouter(prefix="/payments", tags=["payments"], responses=PROBLEM_RESPONSES)


@router.post(
    "/checkout",
    response_model=CheckoutOut,
    summary="Create an order and its one-time link to the payment page",
    dependencies=[Depends(require_trusted_origin), CHECKOUT_LIMIT],
)
async def create_checkout(
    body: CheckoutIn,
    current: CurrentUserDep,
    db: SessionDep,
    gateway: PaymentGatewayDep,
    settings: Settings = Depends(get_settings),
) -> CheckoutOut:
    return await service.create_checkout(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
        gateway=gateway,
        email=current.email,
    )


@router.get(
    "/orders/{order_id}",
    response_model=OrderStatusOut,
    summary="Where one of the student's orders stands",
    dependencies=[STATUS_LIMIT],
)
async def order_status(
    order_id: uuid.UUID, current: CurrentUserDep, db: SessionDep
) -> OrderStatusOut:
    return await service.order_status(db, current.id, order_id)


@router.get(
    "/history",
    response_model=list[PaymentRecordOut],
    summary="The student's payments, newest first",
    dependencies=[READ_LIMIT],
)
async def history(current: CurrentUserDep, db: SessionDep) -> list[PaymentRecordOut]:
    return await service.history(db, current.id)


@router.post(
    "/orders/{order_id}/receipt",
    status_code=204,
    summary="Email a paid order's receipt again",
    dependencies=[Depends(require_trusted_origin), RECEIPT_LIMIT],
)
async def receipt_again(order_id: uuid.UUID, current: CurrentUserDep, db: SessionDep) -> None:
    await service.request_receipt(db, current.id, order_id)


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
    summary="The paid plan the student holds now, if any",
    dependencies=[READ_LIMIT],
)
async def get_subscription(current: CurrentUserDep, db: SessionDep) -> SubscriptionOut:
    return await service.get_subscription(db=db, user_id=current.id)


# --- the payment page -----------------------------------------------------------------------------


@router.post(
    "/handoff/view",
    response_model=HandoffView,
    summary="What the payment page shows for its link",
    dependencies=[
        Depends(require_payment_page),
        per_network(Limit("payment_page_view", 60, 600)),
    ],
)
async def handoff_view(
    body: HandoffIn, db: SessionDep, settings: Settings = Depends(get_settings)
) -> HandoffView:
    return await service.handoff_view(db, settings, body.token)


@router.post(
    "/handoff/confirm",
    response_model=HandoffView,
    summary="The payment page's report of a payment Razorpay took",
    dependencies=[
        Depends(require_payment_page),
        per_network(Limit("payment_page_confirm", 30, 600)),
    ],
)
async def handoff_confirm(
    body: HandoffConfirmIn,
    db: SessionDep,
    gateway: PaymentGatewayDep,
    settings: Settings = Depends(get_settings),
) -> HandoffView:
    return await service.handoff_confirm(
        db, settings, gateway, body.token, body.payment_id, body.signature
    )


@router.post(
    "/handoff/failed",
    status_code=204,
    summary="The payment page's word that an attempt failed (for the app to say why)",
    dependencies=[
        Depends(require_payment_page),
        per_network(Limit("payment_page_failed", 30, 600)),
    ],
)
async def handoff_failed(
    body: HandoffFailedIn, db: SessionDep, settings: Settings = Depends(get_settings)
) -> None:
    await service.handoff_failed(db, settings, body.token, body.code)


# --- Razorpay -------------------------------------------------------------------------------------


@router.post("/webhook", summary="Razorpay's events (signed)")
async def razorpay_webhook(
    request: Request,
    db: SessionDep,
    gateway: PaymentGatewayDep,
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
    try:
        decoded = json.loads(raw_body.decode())
    except (UnicodeDecodeError, ValueError):
        decoded = None
    payload = decoded if isinstance(decoded, dict) else {}
    return await service.handle_webhook(
        db=db,
        raw_body=raw_body,
        signature_header=x_razorpay_signature,
        event_id_header=x_razorpay_event_id,
        payload=payload,
        settings=settings,
        gateway=gateway,
    )
