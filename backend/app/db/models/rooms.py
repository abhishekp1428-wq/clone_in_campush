"""A Duo's rooms, shared through the server (module ``rooms``, Phase 15).

- **Invitations** to a room (optionally an activity in it). At most one pending
  per Duo and room (a partial unique index); they expire after 24 hours.
- **The music queue**: each track once per Duo, in order (``position``); the
  starter songs have no ``added_by``.
- **Reactions**: one per member per track, and one per member per film's
  "That scene…". When both members have reacted, the moment is kept
  (``duo_moments``).
- **Media state**: per Duo, what the music and the film are doing. Play, pause,
  seek and select are stamped by the server (``effective_at``) and versioned:
  of two states, the higher version is newer.
"""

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
    PrimaryKeyConstraint,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import (
    ActivityKind,
    DuoRoom,
    InvitationStatus,
    MediaKind,
    SceneReactionKind,
    TrackReactionKind,
)


class DuoInvitation(Base):
    __tablename__ = "duo_invitations"
    __table_args__ = (
        Index(
            "uq_duo_invitations_pending_room",
            "match_id",
            "room",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index("ix_duo_invitations_match_id_created_at", "match_id", "created_at"),
        Index(
            "ix_duo_invitations_pending_expiry",
            "expires_at",
            postgresql_where=text("status = 'pending'"),
        ),
        Index("ix_duo_invitations_from_user_id", "from_user_id"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    from_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    room: Mapped[DuoRoom] = mapped_column(str_enum(DuoRoom, "duo_room"), nullable=False)
    activity: Mapped[ActivityKind | None] = mapped_column(
        str_enum(ActivityKind, "invitation_activity_kind", length=40)
    )
    status: Mapped[InvitationStatus] = mapped_column(
        str_enum(InvitationStatus, "invitation_status"),
        nullable=False,
        default=InvitationStatus.PENDING,
    )
    # The invited member has seen it (the sender then sees "Waiting for …").
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = created_at_column()


class DuoQueueItem(Base):
    __tablename__ = "duo_queue_items"
    __table_args__ = (
        UniqueConstraint(
            "match_id",
            "source",
            "source_track_id",
            name="uq_duo_queue_items_match_id_source_source_track_id",
        ),
        UniqueConstraint("match_id", "position"),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint("source IN ('sample', 'itunes')", name="source_valid"),
        Index(
            "ix_duo_queue_items_added_by_id",
            "added_by_id",
            postgresql_where=text("added_by_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    track_id: Mapped[str] = mapped_column(String(80), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="sample")
    source_track_id: Mapped[str] = mapped_column(String(80), nullable=False)
    # Null: one of the songs every queue starts with.
    added_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    # An Epidemic Sound song's details (``es:`` ids, app.modules.rooms.tracks); null for
    # the catalogue's, whose details are the catalogue's.
    title: Mapped[str | None] = mapped_column(String(200))
    artist: Mapped[str | None] = mapped_column(String(200))
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    artwork_url: Mapped[str | None] = mapped_column(String(2048))
    link: Mapped[str | None] = mapped_column(String(2048))
    created_at: Mapped[datetime] = created_at_column()


class DuoTrackReaction(Base):
    __tablename__ = "duo_track_reactions"
    __table_args__ = (
        PrimaryKeyConstraint("match_id", "source", "source_track_id", "user_id"),
        CheckConstraint("source IN ('sample', 'itunes')", name="source_valid"),
        Index("ix_duo_track_reactions_user_id", "user_id"),
    )

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    track_id: Mapped[str] = mapped_column(String(80), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="sample")
    source_track_id: Mapped[str] = mapped_column(String(80), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reaction: Mapped[TrackReactionKind] = mapped_column(
        str_enum(TrackReactionKind, "track_reaction_kind"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class DuoSceneReaction(Base):
    __tablename__ = "duo_scene_reactions"
    __table_args__ = (
        PrimaryKeyConstraint("match_id", "movie_id", "user_id"),
        Index("ix_duo_scene_reactions_user_id", "user_id"),
    )

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    movie_id: Mapped[str] = mapped_column(String(80), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reaction: Mapped[SceneReactionKind] = mapped_column(
        str_enum(SceneReactionKind, "scene_reaction_kind"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()


class DuoMediaState(Base):
    """What the Duo's music or film is doing, as of ``effective_at``."""

    __tablename__ = "duo_media_states"
    __table_args__ = (
        PrimaryKeyConstraint("match_id", "media"),
        CheckConstraint("position_ms >= 0", name="position_non_negative"),
        CheckConstraint("version >= 1", name="version_positive"),
    )

    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    media: Mapped[MediaKind] = mapped_column(str_enum(MediaKind, "media_kind"), nullable=False)
    # Music: the queue item playing (or cued). Film: the chosen film.
    queue_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("duo_queue_items.id", ondelete="SET NULL")
    )
    movie_id: Mapped[str | None] = mapped_column(String(80))
    playing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Where it was at ``effective_at``; while playing it moves on with the clock.
    position_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    effective_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    version: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1, server_default="1")
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    updated_at: Mapped[datetime] = updated_at_column()
