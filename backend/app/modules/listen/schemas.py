"""Song search and stream DTOs for the Duo Music Room (``provider``)."""

from __future__ import annotations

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


class ListenStatus(ApiModel):
    """Whether song search can be used here (never on a deployed server without a
    commercial agreement, nor without a key): asked without calling the provider."""

    available: bool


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
