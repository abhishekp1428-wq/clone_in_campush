"""Campus Games multiplayer rooms, players, invitations, and stats (module ``campus_games``).

Every game state mutation happens under a row lock on ``campus_game_rooms`` so
concurrent requests cannot double-roll, double-move, or desynchronize.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, updated_at_column, uuid_pk


class CampusGameRoom(Base):
    """A multiplayer game room scoped to one campus."""

    __tablename__ = "campus_game_rooms"
    __table_args__ = (
        CheckConstraint(
            "game_type IN ('ludo', 'chess', 'quiz_battle', 'word_battle')",
            name="game_type_valid",
        ),
        CheckConstraint(
            "visibility IN ('private', 'friends', 'campus')",
            name="visibility_valid",
        ),
        CheckConstraint(
            "status IN ('waiting', 'playing', 'finished', 'cancelled')",
            name="status_valid",
        ),
        CheckConstraint("max_players BETWEEN 2 AND 4", name="max_players_range"),
        CheckConstraint("version >= 1", name="version_positive"),
        Index("ix_campus_game_rooms_college_status_created", "college_id", "status", "created_at"),
        Index("ix_campus_game_rooms_status_updated", "status", "updated_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    room_code: Mapped[str] = mapped_column(String(8), nullable=False, unique=True)
    college_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("colleges.id", ondelete="CASCADE"), nullable=False
    )
    host_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    game_type: Mapped[str] = mapped_column(String(24), nullable=False)
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="private")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="waiting")
    max_players: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=2)
    version: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1, server_default="1")
    winner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    state_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    settings_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class CampusGamePlayer(Base):
    """A seated player in a Campus Game room."""

    __tablename__ = "campus_game_players"
    __table_args__ = (
        UniqueConstraint("room_id", "seat"),
        CheckConstraint("seat BETWEEN 0 AND 3", name="seat_range"),
        CheckConstraint(
            "result IS NULL OR result IN ('win', 'loss', 'draw', 'forfeit')",
            name="result_valid",
        ),
        Index("ix_campus_game_players_user_joined", "user_id", "joined_at"),
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("campus_game_rooms.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    seat: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    result: Mapped[str | None] = mapped_column(String(16))
    connected: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    last_seen_at: Mapped[datetime] = created_at_column()
    joined_at: Mapped[datetime] = created_at_column()


class CampusGameInvite(Base):
    """A direct game invitation between two students on the same campus."""

    __tablename__ = "campus_game_invites"
    __table_args__ = (
        CheckConstraint("from_user_id <> to_user_id", name="not_self"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')",
            name="status_valid",
        ),
        Index("ix_campus_game_invites_to_status_expires", "to_user_id", "status", "expires_at"),
        Index("ix_campus_game_invites_room_status", "room_id", "status"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("campus_game_rooms.id", ondelete="CASCADE"), nullable=False
    )
    from_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    to_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class CampusGameStats(Base):
    """Persistent campus game statistics, leaderboard standing, and achievements."""

    __tablename__ = "campus_game_stats"
    __table_args__ = (
        CheckConstraint("games_played >= 0", name="games_played_non_negative"),
        CheckConstraint("wins >= 0", name="wins_non_negative"),
        CheckConstraint("losses >= 0", name="losses_non_negative"),
        CheckConstraint("draws >= 0", name="draws_non_negative"),
        Index("ix_campus_game_stats_college_points", "college_id", "total_points", "wins"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    college_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("colleges.id", ondelete="CASCADE"), nullable=False
    )
    games_played: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    losses: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    draws: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    total_points: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    current_streak: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    best_streak: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    ludo_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    chess_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    quiz_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    word_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    achievements_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    updated_at: Mapped[datetime] = updated_at_column()
