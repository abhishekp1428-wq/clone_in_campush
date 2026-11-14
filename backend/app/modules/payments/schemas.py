"""Payment and subscription DTOs (Phase 19, PY1 to PY6)."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.schemas import ApiModel


class CheckoutIn(ApiModel):
    #: Exactly one of the two: a plan, or a pack of add-on swaps.
    plan_id: str | None = Field(default=None, max_length=32)
    pack_id: str | None = Field(default=None, max_length=32)
    idempotency_key: str | None = Field(default=None, max_length=64)


class CheckoutOut(ApiModel):
    key_id: str
    simulated: bool = False
    order_id: str | None = None
    subscription_id: str | None = None
    amount: int
    currency: str
    plan_id: str | None = None
    pack_id: str | None = None
    name: str


class SwapPackOut(ApiModel):
    id: str
    name: str
    swaps: int
    price_paise: int
    currency: str


class VerifyPaymentIn(ApiModel):
    payment_id: str
    signature: str
    order_id: str | None = None
    subscription_id: str | None = None


class VerifyPaymentOut(ApiModel):
    success: bool
    #: One of the two is set, matching the order: a plan, or a pack of swaps.
    plan_id: str | None = None
    pack_id: str | None = None
    #: How many swaps a pack added, so the app can say so without another call.
    swaps_added: int | None = None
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
