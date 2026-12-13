"""Discovery: preferences, passes, blocks, reports and Set me up picks (modules
``discovery`` / safety)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import GenderPreference, ReportReason, ReportStatus, ReportSubject


class DiscoveryPreference(Base):
    __tablename__ = "discovery_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    gender_pref: Mapped[GenderPreference] = mapped_column(
        str_enum(GenderPreference, "gender_preference"),
        nullable=False,
        default=GenderPreference.EVERYONE,
    )
    # {"years": [...], "programs": [...], "intentions": [...], "interests": [...],
    #  "vibes": [...], "rhythms": [...]}. Validated by the discovery module.
    filters: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class Pass(Base):
    """ "Not now" on a profile. Deleted when the pass is undone."""

    __tablename__ = "passes"
    __table_args__ = (
        CheckConstraint("from_user_id <> to_user_id", name="not_self"),
        Index("ix_passes_from_user_id_created_at", "from_user_id", "created_at"),
        Index("ix_passes_to_user_id", "to_user_id"),
    )

    from_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    to_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = created_at_column()


class Block(Base):
    """A block hides the two people from each other in both directions."""

    __tablename__ = "blocks"
    __table_args__ = (CheckConstraint("blocker_id <> blocked_id", name="not_self"),)

    blocker_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    blocked_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = created_at_column()


class Report(Base):
    """A report about another user or their content. The reporter's identity is never
    shown to the reported person; the person disappears from the reporter's Discover.
    Reports about one subject share a moderation case."""

    __tablename__ = "reports"
    __table_args__ = (
        UniqueConstraint("reporter_id", "subject_type", "subject_id"),
        CheckConstraint("reporter_id <> subject_user_id", name="not_self"),
        Index("ix_reports_status_created_at", "status", "created_at"),
        Index("ix_reports_reporter_id_subject_user_id", "reporter_id", "subject_user_id"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    reporter_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    subject_type: Mapped[ReportSubject] = mapped_column(
        str_enum(ReportSubject, "report_subject"), nullable=False
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    subject_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reason: Mapped[ReportReason] = mapped_column(
        str_enum(ReportReason, "report_reason"), nullable=False
    )
    detail: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[ReportStatus] = mapped_column(
        str_enum(ReportStatus, "report_status"), nullable=False, default=ReportStatus.OPEN
    )
    case_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("moderation_cases.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class SetMeUpPick(Base):
    """One person the server picked for a student ("Set me up").

    Never the same person twice for one student (the unique pair). ``counts``
    are the three numbers the reveal shows, as they were sent: candidates,
    those sharing an interest, those here for the same thing, each NULL when it
    was under three. ``void_at`` is set when the pick stopped being valid
    through the other person (they blocked the student, lost their account or
    went Incognito); a void pick doesn't count against the allowance. Nothing
    here is ever shown to the person picked.
    """

    __tablename__ = "set_me_up_picks"
    __table_args__ = (
        UniqueConstraint("user_id", "picked_user_id"),
        CheckConstraint("user_id <> picked_user_id", name="not_self"),
        CheckConstraint("cardinality(counts) = 3", name="three_counts"),
        Index("ix_set_me_up_picks_user_id_created_at", "user_id", text("created_at DESC")),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    picked_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = created_at_column()
    counts: Mapped[list[int | None]] = mapped_column(ARRAY(Integer), nullable=False)
    liked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    void_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
