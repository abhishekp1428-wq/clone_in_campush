"""Plans and entitlements (module ``likes``; payments arrive in a later phase).

``plans`` is reference data written by migrations (the product's plan table:
prices and like allowances). ``entitlements`` records who has a paid plan and
for how long; until payments exist, only an operator grant can create one.
"""

from __future__ import annotations

import uuid
from datetime import datetime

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
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import EntitlementSource, PlanPeriod


class Plan(Base):
    __tablename__ = "plans"
    __table_args__ = (
        CheckConstraint("price_paise >= 0", name="price_non_negative"),
        CheckConstraint("likes_per_period IS NULL OR likes_per_period > 0", name="likes_positive"),
        CheckConstraint(
            "message_allowance IS NULL OR message_allowance >= 0",
            name="message_allowance_non_negative",
        ),
        CheckConstraint(
            "feature_use_allowance IS NULL OR feature_use_allowance >= 0",
            name="feature_use_allowance_non_negative",
        ),
        CheckConstraint(
            "message_char_limit IS NULL OR message_char_limit > 0",
            name="message_char_limit_positive",
        ),
        CheckConstraint("pick_allowance >= 0", name="pick_allowance_non_negative"),
        CheckConstraint("pick_period IN ('week', 'day')", name="pick_period_valid"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    price_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    period: Mapped[PlanPeriod] = mapped_column(str_enum(PlanPeriod, "plan_period"), nullable=False)
    # How often the allowances below start again, when that is not simply how
    # long the plan lasts. Crush+ is bought for thirty days but hands its swaps
    # out fifteen at a time, a week at a time, so a month's worth cannot be spent
    # in an afternoon and leave four empty weeks behind it. NULL means the plan's
    # own period, which is the case for everything else.
    quota_period_days: Mapped[int | None] = mapped_column(Integer)
    # NULL means unlimited on all three: Crush+ has no ceiling, and a sentinel
    # number would be one the UI had to keep pretending wasn't there.
    likes_per_period: Mapped[int | None] = mapped_column(Integer)
    # False on Free: its swaps are a one-off allowance per student, used once and
    # never refilled, however many periods pass or plans come and go. Paid plans
    # refill with every period. Messages and the rooms refill on every plan.
    likes_refill: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    # Messages a student may send across all their Duos in a period.
    message_allowance: Mapped[int | None] = mapped_column(Integer)
    # How long one of those messages may be. NULL is the app's own maximum.
    #
    # Free's single message is short on purpose. Left at the full length it is
    # not a conversation opener, it is one free delivery of a phone number: the
    # student writes their Instagram handle, the pair leave for WhatsApp, and
    # the app has given away the only thing it had to sell. A short message is
    # enough to say something and not enough to hand over an address book.
    # Where this is set, contact details are refused as well (``chat.service``, and
    # what's typed in a Duo's games in ``activities.service``).
    message_char_limit: Mapped[int | None] = mapped_column(Integer)
    # Uses of everything else that isn't free to all: Duo rooms and activities.
    # Campus is open to everyone and never counted.
    feature_use_allowance: Mapped[int | None] = mapped_column(Integer)
    # Set me up: how many picks a student gets in each calendar period, India
    # time ("week" from Monday 00:00, "day" from 00:00). Calendar periods, not
    # the rolling ones swaps use, so "your next pick is ready Monday" is true.
    pick_allowance: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    pick_period: Mapped[str] = mapped_column(
        String(8), nullable=False, default="week", server_default="week"
    )
    badge: Mapped[str | None] = mapped_column(String(40))
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class Entitlement(Base):
    __tablename__ = "entitlements"
    __table_args__ = (
        CheckConstraint("valid_until > valid_from", name="validity_order"),
        Index("ix_entitlements_user_id_valid_until", "user_id", "valid_until"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False
    )
    source: Mapped[EntitlementSource] = mapped_column(
        str_enum(EntitlementSource, "entitlement_source"), nullable=False
    )
    valid_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    note: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = created_at_column()
