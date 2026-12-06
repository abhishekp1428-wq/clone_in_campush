"""Payments: orders, Razorpay's webhook events, swap packs and refunds.

A student pays on our own payment page in their phone's browser (never inside
the app), reached through a one-time link (``handoff_token_hash``). A paid plan
only ever comes from a verified payment or an audited operator grant, and money
is never kept for nothing: a payment that can't be delivered is refunded
(``payment_refunds``).
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import PaymentProvider, PaymentStatus, RefundReason, RefundStatus


class PaymentOrder(Base):
    __tablename__ = "payment_orders"
    __table_args__ = (
        Index("ix_payment_orders_user_id_status", "user_id", "status"),
        # An order is for a plan or for a pack of swaps, never both and never
        # neither: the two are paid for the same way and granted differently.
        CheckConstraint("(plan_id IS NOT NULL) <> (pack_id IS NOT NULL)", name="plan_or_pack"),
        Index(
            "uq_payment_orders_user_id_idempotency_key",
            "user_id",
            "idempotency_key",
            unique=True,
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    # Empty once the account is deleted: the record stays (accounting law
    # requires it), the person doesn't.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    plan_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("plans.id", ondelete="RESTRICT")
    )
    #: Set instead of `plan_id` when the payment is for add-on swaps.
    pack_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("swap_packs.id", ondelete="RESTRICT")
    )
    provider: Mapped[PaymentProvider] = mapped_column(
        str_enum(PaymentProvider, "payment_provider"),
        nullable=False,
        default=PaymentProvider.RAZORPAY,
    )
    status: Mapped[PaymentStatus] = mapped_column(
        str_enum(PaymentStatus, "payment_status"), nullable=False, default=PaymentStatus.CREATED
    )
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR")
    razorpay_order_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), index=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(64))
    # The one-time link to our payment page (``payments.handoff``): a keyed
    # scramble of its token, never the token, and when it stops working.
    handoff_token_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    handoff_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Why the last attempt to pay failed, as a code the app words (``FailureCode``).
    # The student can try again on the same order while its link lasts.
    last_failure_code: Mapped[str | None] = mapped_column(String(32))
    last_failure_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When the confirmation email went out: the outbox can deliver an event twice,
    # and a student should get one receipt per payment.
    receipt_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class PaymentWebhookEvent(Base):
    __tablename__ = "payment_webhook_events"

    id: Mapped[uuid.UUID] = uuid_pk()
    event_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class SwapPack(Base):
    """A one-off purchase of extra swaps.

    Running out mid-week used to mean buying a whole plan again, which charges
    a week's price for a handful of swaps. These are deliberately dearer per
    swap than any plan: an add-on is the convenient option, never the cheap
    one, or nobody would ever subscribe.

    What they buy lands in the same ledger as the swaps a student earns from
    invites and their ID card, and like those it never expires.
    """

    __tablename__ = "swap_packs"
    __table_args__ = (
        CheckConstraint("swaps > 0", name="swaps_positive"),
        CheckConstraint("price_paise > 0", name="price_positive"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    swaps: Mapped[int] = mapped_column(Integer, nullable=False)
    price_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="INR")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    sort_order: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class PaymentRefund(Base):
    """Money sent back for one payment, by Razorpay.

    Either the owner refunded a purchase from the admin console, or the server
    refunded a payment it couldn't deliver (a second payment for one order, a
    plan paid while another already ran, an account deleted meanwhile, an amount
    that didn't match). One refund per payment, always in full.

    ``razorpay_refund_id`` is empty until Razorpay accepts it: a refund that
    couldn't be asked for yet is retried by the payments reconciler.
    """

    __tablename__ = "payment_refunds"
    __table_args__ = (Index("ix_payment_refunds_status_created_at", "status", "created_at"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("payment_orders.id", ondelete="RESTRICT"), index=True
    )
    razorpay_payment_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    razorpay_refund_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    reason: Mapped[RefundReason] = mapped_column(
        str_enum(RefundReason, "refund_reason", length=24), nullable=False
    )
    status: Mapped[RefundStatus] = mapped_column(
        str_enum(RefundStatus, "refund_status", length=16), nullable=False
    )
    # The owner who refunded, and the reason they wrote down (owner refunds only).
    requested_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("admin_users.id", ondelete="SET NULL")
    )
    note: Mapped[str | None] = mapped_column(String(200))
    # Razorpay's code when it refused or failed the refund (never its prose).
    error_code: Mapped[str | None] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()
