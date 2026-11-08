"""Payment and subscription DTOs (Phase 19, PY1 to PY6)."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.schemas import ApiModel


class CheckoutIn(ApiModel):
    plan_id: str
    idempotency_key: str | None = Field(default=None, max_length=64)


class CheckoutOut(ApiModel):
    key_id: str
    simulated: bool = False
    order_id: str | None = None
    subscription_id: str | None = None
    amount: int
    currency: str
    plan_id: str
    name: str


class VerifyPaymentIn(ApiModel):
    payment_id: str
    signature: str
    order_id: str | None = None
    subscription_id: str | None = None


class VerifyPaymentOut(ApiModel):
    success: bool
    plan_id: str
    status: str
    valid_until: datetime


class SubscriptionOut(ApiModel):
    active: bool
    plan_id: str | None = None
    plan_name: str | None = None
    status: str | None = None
    valid_until: datetime | None = None
    cancel_at_period_end: bool = False


class CancelSubscriptionOut(ApiModel):
    cancelled: bool
    effective_at: datetime
