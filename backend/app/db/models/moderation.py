"""Moderation cases and actions (module ``moderation``).

Reports (``reports``, owned by the same module) are grouped into one open case
per reported subject. Every decision about a case or an account is an
append-only ``moderation_actions`` row, and is also written to the audit log.
Reporters are never revealed to the reported person.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import CaseStatus, ModerationActionKind, ReportSubject


class ModerationCase(Base):
    __tablename__ = "moderation_cases"
    __table_args__ = (
        # At most one open case per subject: new reports join it.
        Index(
            "uq_moderation_cases_open_subject",
            "subject_type",
            "subject_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
        Index("ix_moderation_cases_status_updated_at", "status", "updated_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    subject_type: Mapped[ReportSubject] = mapped_column(
        str_enum(ReportSubject, "report_subject"), nullable=False
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    # Kept when the account is deleted: the case is a record of what happened.
    subject_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    status: Mapped[CaseStatus] = mapped_column(
        str_enum(CaseStatus, "case_status"), nullable=False, default=CaseStatus.OPEN
    )
    report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    resolution: Mapped[ModerationActionKind | None] = mapped_column(
        str_enum(ModerationActionKind, "moderation_action_kind")
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class ModerationAction(Base):
    """One decision, never edited or deleted. ``actor_admin_id`` is the console
    admin who decided (Phase 20); operator-CLI actions name the operator in
    ``actor_label``, which every decision carries."""

    __tablename__ = "moderation_actions"
    __table_args__ = (Index("ix_moderation_actions_target_user_id", "target_user_id"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    case_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("moderation_cases.id", ondelete="SET NULL"), index=True
    )
    target_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    action: Mapped[ModerationActionKind] = mapped_column(
        str_enum(ModerationActionKind, "moderation_action_kind"), nullable=False
    )
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    # What was removed, e.g. "photo:<asset id>".
    content_ref: Mapped[str | None] = mapped_column(String(80))
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    # Admins are their own table, so an admin can't go in ``actor_user_id``
    # (its foreign key is ``users``).
    actor_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("admin_users.id", ondelete="SET NULL")
    )
    actor_label: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = created_at_column()
