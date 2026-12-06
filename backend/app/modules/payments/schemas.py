"""Payment DTOs.

The app never handles a payment itself. It asks for a checkout, sends the
student to our payment page with the link it gets back, and then only reads
where the order stands. The page proves itself with the link's token.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.core.schemas import ApiModel

#: Why an attempt to pay didn't go through, worded by the app and the page.
FailureCode = Literal["cancelled", "declined", "timed_out", "failed"]
#: Where an order stands, as the student sees it.
OrderState = Literal["pending", "paid", "failed", "expired", "refunded"]
#: Why money went back (``RefundReason``).
RefundBecause = Literal["owner", "duplicate", "plan_conflict", "account_deleted", "amount_mismatch"]
#: What the payment page may do with its link.
HandoffState = Literal["ready", "paid", "expired", "refunded"]
#: A link token: 32 random bytes, URL-safe base64.
Token = Annotated[str, Field(min_length=40, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]


class CheckoutIn(ApiModel):
    #: Exactly one of the two: a plan, or a pack of add-on swaps.
    plan_id: str | None = Field(default=None, max_length=32)
    pack_id: str | None = Field(default=None, max_length=32)
    #: One per tap of Buy: a retry after a dropped connection gets the same order.
    idempotency_key: str = Field(min_length=8, max_length=64)


class CheckoutOut(ApiModel):
    """An order, and the one-time link to pay for it on our payment page."""

    order_id: uuid.UUID
    pay_url: str
    expires_at: datetime
    name: str
    amount: int
    currency: str
    plan_id: str | None = None
    pack_id: str | None = None


class OrderStatusOut(ApiModel):
    """Where one order stands (the app asks while the student pays)."""

    order_id: uuid.UUID
    state: OrderState
    #: Why the last attempt failed, when one did.
    failure_code: FailureCode | None = None
    #: A refunded order: why (a plan already running, a second payment, …).
    refunded_because: RefundBecause | None = None
    name: str
    plan_id: str | None = None
    pack_id: str | None = None
    amount: int
    currency: str
    created_at: datetime
    paid_at: datetime | None = None
    #: A paid plan: when it ends.
    valid_until: datetime | None = None
    #: A paid pack: how many swaps it added.
    swaps_added: int | None = None


class RefundOut(ApiModel):
    status: Literal["pending", "requested", "processed", "failed"]
    amount: int
    currency: str
    created_at: datetime
    processed_at: datetime | None = None


class PaymentRecordOut(ApiModel):
    """One payment in the student's history."""

    order_id: uuid.UUID
    name: str
    state: OrderState
    amount: int
    currency: str
    created_at: datetime
    paid_at: datetime | None = None
    #: Razorpay's id for the payment: what support and the bank ask for.
    payment_id: str | None = None
    refund: RefundOut | None = None


class SwapPackOut(ApiModel):
    id: str
    name: str
    swaps: int
    price_paise: int
    currency: str


class SubscriptionOut(ApiModel):
    """The paid plan the student holds now, if any (one period; nothing renews)."""

    active: bool
    plan_id: str | None = None
    plan_name: str | None = None
    valid_until: datetime | None = None


# --- the payment page -----------------------------------------------------------------------------


class HandoffIn(ApiModel):
    token: Token


class HandoffCheckout(ApiModel):
    """What Razorpay's checkout needs, only while the link can still be paid."""

    key_id: str
    razorpay_order_id: str
    #: Local development only: no Razorpay, the page offers to simulate.
    simulated: bool = False


class HandoffView(ApiModel):
    state: HandoffState
    name: str
    amount: int
    currency: str
    #: The account it's for, partly hidden ("25…@mitsgwl.ac.in").
    account_hint: str
    expires_at: datetime
    checkout: HandoffCheckout | None = None


class HandoffConfirmIn(ApiModel):
    token: Token
    payment_id: str = Field(min_length=1, max_length=64)
    signature: str = Field(min_length=1, max_length=128)


class HandoffFailedIn(ApiModel):
    token: Token
    code: FailureCode


# --- the owner's console --------------------------------------------------------------------------


class AdminPaymentOut(PaymentRecordOut):
    refund_reason: str | None = None
    refund_note: str | None = None
    refund_error: str | None = None


class AdminRefundIn(ApiModel):
    #: Kept in the audit trail and on the refund (the student isn't shown it).
    reason: str = Field(min_length=3, max_length=200)
