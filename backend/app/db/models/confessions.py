"""Confessions on the campus wall (Phase 17).

A confession is scoped to the student's college. Identity is strictly anonymous
to every student (decision D7): no student response ever contains author_id,
name, username or photo. The author is stored for ownership (author deletion,
'mine' filter) and moderation only.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, updated_at_column, uuid_pk


class Confession(Base):
    __tablename__ = "confessions"
    __table_args__ = (
        CheckConstraint("loves_count >= 0", name="loves_count_non_negative"),
        CheckConstraint("report_count >= 0", name="report_count_non_negative"),
        CheckConstraint("length(text) >= 10 AND length(text) <= 280", name="text_length_valid"),
        Index("ix_confessions_college_id_created_at", "college_id", "created_at"),
        Index("ix_confessions_college_id_loves_count", "college_id", "loves_count", "created_at"),
        Index("ix_confessions_author_id_created_at", "author_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    college_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("colleges.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    text: Mapped[str] = mapped_column(String(280), nullable=False)
    loves_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    report_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    # Set when report_count >= 3 (D8 auto-hide threshold) or when a moderator hides it.
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class ConfessionLove(Base):
    """Tracks which students have loved a confession (at most once per student)."""

    __tablename__ = "confession_loves"

    confession_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("confessions.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = created_at_column()
