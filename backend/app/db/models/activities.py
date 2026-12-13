"""Duo activities and the moments they leave (module ``activities``, Phase 14).

- **Runs**: one play of an activity. At most one open run per Duo and kind (a
  partial unique index), so starting one when it's already open resumes it.
  ``content`` is what the server picked for the run (question ids, options);
  it never holds an answer.
- **Answers** are sealed: each member's answer for a round is encrypted by the
  application (``FieldCipher``, purpose ``activity-answer``, bound to the run)
  and shown to the other member only once the rules of the activity reveal it.
  The client names each answer (``client_command_id``), so a retry returns the
  first instead of answering twice.
- **Moments**: something the two did together, at most one per source
  (``source_key``, e.g. ``run:<id>``). Phase 16 completes them.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    PrimaryKeyConstraint,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import ActivityKind, ActivityRunStatus, MomentKind


class ActivityRun(Base):
    __tablename__ = "activity_runs"
    __table_args__ = (
        Index(
            "uq_activity_runs_open_kind",
            "match_id",
            "kind",
            unique=True,
            postgresql_where=text("status <> 'completed'"),
        ),
        Index("ix_activity_runs_match_id_updated_at", "match_id", "updated_at"),
        # The weekly board reads a campus's finished runs by week.
        Index(
            "ix_activity_runs_completed_at",
            "completed_at",
            postgresql_where=text("status = 'completed'"),
        ),
        Index("ix_activity_runs_started_by_id", "started_by_id"),
        CheckConstraint("version >= 1", name="version_positive"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[ActivityKind] = mapped_column(
        str_enum(ActivityKind, "activity_kind", length=40), nullable=False
    )
    status: Mapped[ActivityRunStatus] = mapped_column(
        str_enum(ActivityRunStatus, "activity_run_status"),
        nullable=False,
        default=ActivityRunStatus.OPEN,
    )
    started_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # What the server picked: question ids, options. Never an answer, but it may
    # hold secret words (Petals' offers, Rough Sketch's word): never serialize it
    # whole; each game's view decides what a member may see.
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    # Settled at the end, e.g. the film a movie pick chose.
    outcome: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # A first-hangout plan pinned to the Duo (AC4); at most one run per Duo has it.
    saved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Bumped by every change, so a member's app can tell which view is newer.
    version: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1, server_default="1")
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class ActivityAnswer(Base):
    """One member's sealed answer for one round of a run."""

    __tablename__ = "activity_answers"
    __table_args__ = (
        PrimaryKeyConstraint("run_id", "user_id", "round_key"),
        UniqueConstraint("run_id", "user_id", "client_command_id"),
        Index("ix_activity_answers_user_id", "user_id"),
    )

    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("activity_runs.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    round_key: Mapped[str] = mapped_column(String(40), nullable=False)
    client_command_id: Mapped[str] = mapped_column(String(64), nullable=False)
    # AES-GCM (purpose "activity-answer", owner: the run's id).
    payload: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[datetime] = created_at_column()


class DuoMoment(Base):
    """Something two people did together, kept as the Duo's shared history."""

    __tablename__ = "duo_moments"
    __table_args__ = (
        UniqueConstraint("match_id", "source_key"),
        Index("ix_duo_moments_match_id_created_at", "match_id", "created_at"),
        # A run's moments, read with its run and cleared when a run is deleted.
        Index("ix_duo_moments_run_id", "run_id", postgresql_where=text("run_id IS NOT NULL")),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[MomentKind] = mapped_column(
        str_enum(MomentKind, "moment_kind", length=40), nullable=False
    )
    # Where it came from ("run:<id>"); one moment per source.
    source_key: Mapped[str] = mapped_column(String(80), nullable=False)
    run_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("activity_runs.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = created_at_column()
