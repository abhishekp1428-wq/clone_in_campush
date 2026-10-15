"""HTTP endpoints for payments and subscriptions (Phase 19, PY1 to PY6)."""

from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Header, Request

from app.core.config import Settings
from app.core.deps import SessionDep, get_settings
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import CurrentUserDep
from app.modules.payments import service
from app.modules.payments.schemas import (
    CancelSubscriptionOut,
    CheckoutIn,
    CheckoutOut,
    SubscriptionOut,
    VerifyPaymentIn,
    VerifyPaymentOut,
)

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
    settings: Settings = Depends(get_settings),
) -> CheckoutOut:
    if settings.app_env.value == "local" and str(current.id).startswith("00000000-0000-0000-0000-"):
        catalog = {
            "crush_plus_weekly": ("Crush+", 2900, "INR"),
            "crush_plus_monthly": ("Crush+ Monthly", 9900, "INR"),
        }
        p_name, p_paise, p_curr = catalog.get(body.plan_id, ("Crush+", 2900, "INR"))
        return CheckoutOut(
            key_id=settings.razorpay_key_id,
            order_id=f"order_{uuid.uuid4().hex[:12]}",
            subscription_id=None,
            amount=p_paise,
            currency=p_curr,
            plan_id=body.plan_id,
            name=p_name,
        )
    return await service.create_checkout(
        db=db,
        user_id=current.id,
        body=body,
        settings=settings,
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
    is_local_demo = str(current.id).startswith("00000000-0000-0000-0000-")
    if settings.app_env.value == "local" and is_local_demo:
        from datetime import UTC, datetime, timedelta
        now = datetime.now(UTC)
        is_monthly = bool(body.subscription_id or "monthly" in (body.order_id or ""))
        target_plan = "crush_plus_monthly" if is_monthly else "crush_plus_weekly"
        days = 30 if target_plan == "crush_plus_monthly" else 7
        return VerifyPaymentOut(
            success=True,
            plan_id=target_plan,
            status="active",
            valid_until=now + timedelta(days=days),
        )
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
