"""Payments and subscriptions (Phase 19, PY1 to PY6).

Integrates Razorpay Checkout, Subscriptions, and webhooks.
A paid plan only ever comes from a verified payment or an audited operator grant.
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
from app.db.enums import PaymentProvider, PaymentStatus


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
    razorpay_subscription_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), index=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(64))
    current_period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When the confirmation email went out: the outbox can deliver an event twice,
    # and a student should get one receipt per payment.
    receipt_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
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
