"""DTOs for Music solo playback and Listen Together rooms."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel


class ListenTrackOut(ApiModel):
    id: str
    title: str
    artist: str
    artwork_url: str | None = None
    duration_ms: int = Field(ge=0)
    bpm: int | None = None
    is_preview_only: bool = True
    genres: list[str] = Field(default_factory=list)


class ListenSearchResponse(ApiModel):
    tracks: list[ListenTrackOut]
    local_prototype_only: bool = True
    licensing_note: str


class TrackStreamOut(ApiModel):
    track_id: str
    url: str
    format: Literal["hls", "mp3"]
    expires_at: datetime | None = None
    is_preview_only: bool = True


class ListenParticipantOut(ApiModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None = None
    role: Literal["host", "listener"]
    is_controller: bool
    connected: bool
    joined_at: datetime


class ListenPlaybackOut(ApiModel):
    playing: bool
    position_ms: int = Field(ge=0)
    effective_at: datetime
    server_time: datetime
    version: int = Field(ge=1)
    updated_by_user_id: uuid.UUID | None = None


class ListenRoomOut(ApiModel):
    room_id: uuid.UUID
    room_code: str
    host_user_id: uuid.UUID
    controller_user_id: uuid.UUID
    track: ListenTrackOut | None = None
    playback: ListenPlaybackOut
    participants: list[ListenParticipantOut]
    local_prototype_only: bool = True
    licensing_note: str
    updated_at: datetime


class CreateListenRoomIn(ApiModel):
    track_id: str | None = Field(default=None, max_length=120)


class JoinListenRoomIn(ApiModel):
    room_code: str = Field(min_length=4, max_length=12)


class ListenCommandIn(ApiModel):
    action: Literal["set_track", "play", "pause", "seek"]
    track_id: str | None = Field(default=None, max_length=120)
    position_ms: int | None = Field(default=None, ge=0)
    expected_version: int | None = Field(default=None, ge=1)


class TransferControlIn(ApiModel):
    controller_user_id: uuid.UUID
