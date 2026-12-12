"""Likes, like quotas, matches and the Duo each match opens (modules ``likes``, ``duos``)."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import MatchEndReason, MatchStatus, SwapBonusReason


class Like(Base):
    """At most one like per direction per pair (Phase 0 BR-24)."""

    __tablename__ = "likes"
    __table_args__ = (
        UniqueConstraint("from_user_id", "to_user_id"),
        CheckConstraint("from_user_id <> to_user_id", name="not_self"),
        Index("ix_likes_to_user_id_created_at", "to_user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    from_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    to_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()


class Match(Base):
    """A mutual like, and the Duo it opens (the match id *is* the Duo id). One row
    per pair, stored with the smaller user id first, so the unique constraint makes
    a duplicate match impossible (Phase 0 BR-26)."""

    __tablename__ = "matches"
    __table_args__ = (
        UniqueConstraint("user_low_id", "user_high_id"),
        CheckConstraint("user_low_id < user_high_id", name="ordered_pair"),
        CheckConstraint("version >= 1", name="version_positive"),
        Index("ix_matches_user_high_id", "user_high_id"),
        Index(
            "ix_matches_ended_by_id",
            "ended_by_id",
            postgresql_where=text("ended_by_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_low_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    user_high_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[MatchStatus] = mapped_column(
        str_enum(MatchStatus, "match_status"), nullable=False, default=MatchStatus.ACTIVE
    )
    # Bumped by every change a Duo snapshot shows, so a client can tell it's stale.
    version: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1, server_default="1")
    # The last message seq given out in this Duo (sends take the row's lock).
    message_seq: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    # For moderators only: members are told "ended", never why.
    end_reason: Mapped[MatchEndReason | None] = mapped_column(
        str_enum(MatchEndReason, "match_end_reason")
    )
    ended_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class DuoMember(Base):
    """One person's own state in a Duo: when they last looked, and whether it's muted."""

    __tablename__ = "duo_members"
    __table_args__ = (Index("ix_duo_members_user_id", "user_id"),)

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    moments_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    muted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Their own After dark switch. The shelf is on only while both members' are;
    # a member with no row yet counts as off (app.modules.duos.after_dark).
    after_dark: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # How far they've read the conversation (a message seq; only moves forward).
    last_read_seq: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    # When they last read, for "Seen 1m ago".
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # How far their device has actually received: the second tick. Like
    # last_read_seq it only moves forward.
    delivered_up_to_seq: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    # Their own leaderboard switches (app.modules.duos.names): either member hiding
    # takes the Duo off the board; names show only while both members show theirs.
    board_hidden: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    board_show_name: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class DuoName(Base):
    """A Duo's name, agreed by both members: one proposed it and the other accepted.
    Unique on its campus while the Duo lasts; a Duo that ends gives its name back."""

    __tablename__ = "duo_names"
    __table_args__ = (
        UniqueConstraint("college_id", "name_key"),
        Index("ix_duo_names_named_by_id", "named_by_id"),
    )

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), primary_key=True
    )
    college_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("colleges.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(24), nullable=False)
    # The name folded for comparing: case, accents and spacing don't make it new.
    name_key: Mapped[str] = mapped_column(String(48), nullable=False)
    # Who proposed it: a report about the name is about them.
    named_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    # Students who reported it; at three it's taken down (the Duo leaves the board).
    report_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class DuoNameProposal(Base):
    """A name one member proposed that the other hasn't answered yet. One per Duo: a
    new proposal, from either member, replaces it."""

    __tablename__ = "duo_name_proposals"

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), primary_key=True
    )
    name: Mapped[str] = mapped_column(String(24), nullable=False)
    name_key: Mapped[str] = mapped_column(String(48), nullable=False)
    proposed_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()


class QuotaPeriod(Base):
    """Likes allowance and usage for one period. ``used`` can never exceed
    ``allowance`` (CHECK), which also backs the atomic decrement."""

    __tablename__ = "quota_periods"
    __table_args__ = (
        UniqueConstraint("user_id", "period_start"),
        CheckConstraint("used >= 0 AND used <= allowance", name="used_within_allowance"),
        CheckConstraint("messages_used >= 0", name="messages_used_non_negative"),
        CheckConstraint("feature_uses_used >= 0", name="feature_uses_used_non_negative"),
        CheckConstraint("period_end > period_start", name="period_order"),
        Index("ix_quota_periods_user_id_period_end", "user_id", "period_end"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False
    )
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    allowance: Mapped[int] = mapped_column(Integer, nullable=False)
    used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Messages sent, and uses of the rooms and activities, in this same period.
    # Checked against the plan at spend time rather than frozen here, so an
    # upgrade mid-period takes effect at once.
    messages_used: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    feature_uses_used: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class SwapBonus(Base):
    """One grant of extra swaps, and why. The ledger behind ``users.bonus_swaps``:
    the unique key is what makes each reason pay out once per student (and an
    invite once per friend), however often the event that triggers it repeats."""

    __tablename__ = "swap_bonuses"
    __table_args__ = (
        UniqueConstraint("user_id", "reason", "ref"),
        CheckConstraint("amount > 0", name="amount_positive"),
        Index(
            "ix_swap_bonuses_source_user_id",
            "source_user_id",
            postgresql_where=text("source_user_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reason: Mapped[SwapBonusReason] = mapped_column(
        str_enum(SwapBonusReason, "swap_bonus_reason"), nullable=False
    )
    # The other student in an invite; empty for a bonus that is the student's own.
    source_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    # What makes this grant distinct within its reason: the other student's id
    # for an invite, the day for a streak, empty for a once-ever bonus.
    ref: Mapped[str] = mapped_column(String(40), nullable=False, default="", server_default="")
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = created_at_column()
