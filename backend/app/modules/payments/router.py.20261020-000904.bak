"""HTTP endpoints for payments and subscriptions (Phase 19, PY1 to PY6)."""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Request

from app.core.config import Settings
from app.core.deps import SessionDep, get_settings
from app.core.errors import PROBLEM_RESPONSES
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
    settings: Settings = Depends(get_settings),
) -> VerifyPaymentOut:
    # No short cut for a well-known id: answering `success: true` here grants
    # nothing, so the student would be told they are on Crush+ while the quota
    # kept refusing their likes. Local development verifies for real against a
    # locally created order (the service skips only the signature there).
    return await service.verify_payment(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
    )


@router.post(
    "/webhook",
    summary="Inbound Razorpay webhook events (PY3)",
)
async def razorpay_webhook(
    request: Request,
    db: SessionDep,
    x_razorpay_signature: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    raw_body = await request.body()
    payload: dict[str, Any]
    try:
        payload = json.loads(raw_body.decode())
    except Exception:
        payload = {}
    return await service.handle_webhook(
        db=db,
        raw_body=raw_body,
        signature_header=x_razorpay_signature,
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
