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
    # The music it is set to, if any, and where in the track it starts. A
    # track that is retired stays referenced: the post keeps playing what it
    # was made with until it expires, which is a day away at most.
    music_track_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("music_tracks.id", ondelete="SET NULL")
    )
    music_start_ms: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    # Provider metadata is cached on the post so an expired provider preview
    # or later catalogue change cannot make the feed lose its song label.
    music_source: Mapped[str | None] = mapped_column(String(12))
    music_id: Mapped[str | None] = mapped_column(String(64))
    music_title: Mapped[str | None] = mapped_column(String(160))
    music_artist: Mapped[str | None] = mapped_column(String(160))
    music_artwork_url: Mapped[str | None] = mapped_column(String(2048))
    music_preview_url: Mapped[str | None] = mapped_column(String(2048))
    music_link: Mapped[str | None] = mapped_column(String(2048))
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
    # Set at three reports, or by a moderator.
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


class CampusPostView(Base):
    """One student having watched one post, once.

    Kept because the author asking "who saw this?" is the strongest pull a
    story has, and because a count the server does not hold is a count the app
    would have to invent.

    The viewer is never told they were counted, and never sees anybody else's
    views — the same rule the like count already follows, where only the
    author sees the number. Rows go with the post, a day after it was shared.
    """

    __tablename__ = "campus_post_views"

    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("campus_posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = created_at_column()


class MusicTrack(Base):
    """A piece of music a post can be set to.

    Reference data, filled by an operator (``python -m app.cli music add``),
    not by students. It is deliberately a table rather than a hardcoded list,
    because the whole point of the shape is that the catalogue is swappable:
    today it is whatever royalty-free clips the operator has licensed and
    uploaded, and a licensed provider built for user content (Feed.fm,
    Epidemic Sound, Songtradr, Lickd) replaces the rows without touching a
    line of the app.

    What it will never be is Spotify. Their developer policy forbids
    synchronising their recordings with video or slideshows, which is exactly
    what setting a photo to music is.
    """

    __tablename__ = "music_tracks"
    __table_args__ = (
        CheckConstraint("duration_ms > 0", name="duration_positive"),
        Index("ix_music_tracks_is_active_sort_order", "is_active", "sort_order"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    title: Mapped[str] = mapped_column(String(80), nullable=False)
    artist: Mapped[str] = mapped_column(String(80), nullable=False)
    #: Where the audio is. A key in the media bucket, signed like a photo.
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    #: What permits this to be here at all, in the operator's own words
    #: ("CC0", "Licensed from X until Y"). Kept because the answer to "can we
    #: use this?" should live beside the thing, not in somebody's inbox.
    licence: Mapped[str] = mapped_column(String(120), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    sort_order: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[datetime] = created_at_column()
