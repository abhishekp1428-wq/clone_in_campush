"""DTOs for Campus Games lobby, rooms, invitations, stats, and leaderboards."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.modules.campus.schemas import CampusPersonOut

GameType = Literal["ludo", "chess", "quiz_battle", "word_battle"]
RoomVisibility = Literal["private", "friends", "campus"]
RoomStatus = Literal["waiting", "playing", "finished", "cancelled"]
PlayerResult = Literal["win", "loss", "draw", "forfeit"]
InviteStatus = Literal["pending", "accepted", "declined", "cancelled", "expired"]
PresenceLabel = Literal["online", "away", "offline"]


class AchievementOut(ApiModel):
    id: str
    title: str
    description: str
    icon: str
    unlocked_at: datetime


class GamePlayerOut(ApiModel):
    public_id: uuid.UUID
    name: str
    photo_url: str | None
    seat: int
    score: int
    result: PlayerResult | None = None
    connected: bool = True
    is_me: bool = False
    is_host: bool = False


class GameRoomOut(ApiModel):
    id: uuid.UUID
    room_code: str
    game_type: GameType
    visibility: RoomVisibility
    status: RoomStatus
    max_players: int
    version: int
    host_public_id: uuid.UUID
    winner_public_id: uuid.UUID | None = None
    players: list[GamePlayerOut]
    state: dict[str, Any]
    started_at: datetime | None = None
    ended_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class CreateRoomIn(ApiModel):
    game_type: GameType
    visibility: RoomVisibility = "private"
    max_players: int = Field(default=2, ge=2, le=4)
    invite_public_id: uuid.UUID | None = None


class JoinRoomIn(ApiModel):
    room_code: str = Field(min_length=4, max_length=12)


class GameActionIn(ApiModel):
    action: str = Field(min_length=1, max_length=32)
    payload: dict[str, Any] = Field(default_factory=dict)


class SendInviteIn(ApiModel):
    room_id: uuid.UUID
    to_public_id: uuid.UUID


class QuickInviteIn(ApiModel):
    game_type: GameType
    to_public_id: uuid.UUID


class CampusGameInviteOut(ApiModel):
    id: uuid.UUID
    room_id: uuid.UUID
    room_code: str
    game_type: GameType
    from_person: CampusPersonOut
    to_person: CampusPersonOut
    status: InviteStatus
    expires_at: datetime
    created_at: datetime


class FriendOnlineOut(ApiModel):
    person: CampusPersonOut
    presence: PresenceLabel
    duo_id: uuid.UUID


class OpenRoomSummaryOut(ApiModel):
    id: uuid.UUID
    room_code: str
    game_type: GameType
    visibility: RoomVisibility
    host: CampusPersonOut
    player_count: int
    max_players: int
    created_at: datetime


class RecentMatchOut(ApiModel):
    room_id: uuid.UUID
    game_type: GameType
    result: PlayerResult | None
    score: int
    opponents: list[CampusPersonOut]
    ended_at: datetime | None


class LeaderboardEntryOut(ApiModel):
    rank: int
    person: CampusPersonOut
    wins: int
    games_played: int
    total_points: int
    current_streak: int
    is_me: bool = False


class GameStatsOut(ApiModel):
    games_played: int
    wins: int
    losses: int
    draws: int
    total_points: int
    current_streak: int
    best_streak: int
    ludo_wins: int
    chess_wins: int
    quiz_wins: int
    word_wins: int
    achievements: list[AchievementOut]


class PlayerGameProfileOut(ApiModel):
    person: CampusPersonOut
    stats: GameStatsOut
    recent_matches: list[RecentMatchOut]


class ActiveRoomRefOut(ApiModel):
    room_id: uuid.UUID
    room_code: str
    game_type: GameType
    status: Literal["waiting", "playing"]


class GamesLobbyOut(ApiModel):
    stats: GameStatsOut
    active_room: ActiveRoomRefOut | None
    friends_online: list[FriendOnlineOut]
    incoming_invites: list[CampusGameInviteOut]
    outgoing_invites: list[CampusGameInviteOut]
    open_rooms: list[OpenRoomSummaryOut]
    recent_matches: list[RecentMatchOut]
    leaderboard: list[LeaderboardEntryOut]
    my_rank: int | None
