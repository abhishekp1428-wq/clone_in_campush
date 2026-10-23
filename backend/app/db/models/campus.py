"""Photo posts in the Campus feed (module ``campus``).

A post is scoped to the author's college and lives for a day: ``expires_at`` is
set when it is created, the feed never shows it afterwards, and housekeeping
deletes it, which releases its photo to the media sweep.

Likes are stored so a student cannot like twice and the author can see the
count; nobody else sees who liked or how many. Games played from a post are
held in Redis only and never reach these tables.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, uuid_pk


class CampusPost(Base):
    __tablename__ = "campus_posts"
    __table_args__ = (
        CheckConstraint("report_count >= 0", name="report_count_non_negative"),
        CheckConstraint("length(caption) <= 220", name="caption_length_valid"),
        Index("ix_campus_posts_college_id_created_at", "college_id", "created_at"),
        Index("ix_campus_posts_author_id_created_at", "author_id", "created_at"),
        Index("ix_campus_posts_expires_at", "expires_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    college_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("colleges.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # One photo per post; the asset is the author's and is purged with the post.
    media_asset_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("media_assets.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    caption: Mapped[str] = mapped_column(String(220), nullable=False, default="")
    report_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    # Set at three reports (the same threshold as Confessions) or by a moderator.
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = created_at_column()


class CampusPostLike(Base):
    """One student's like on one post (at most once each)."""

    __tablename__ = "campus_post_likes"

    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("campus_posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = created_at_column()
