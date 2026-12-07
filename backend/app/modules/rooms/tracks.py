"""What a queued song is: one of the demo catalogue's, or (on a local prototype only)
a song found with Epidemic Sound search (``app.modules.listen``).

An Epidemic Sound song's id in a queue is ``es:<its id>``. It can be queued only while
the provider is allowed (never on a deployed server until a commercial agreement is
in place) and only from a search made in the last hour, whose cached details are
kept with the queued song: its title, artist and length.
"""

from __future__ import annotations

from dataclasses import dataclass

from redis.asyncio import Redis

from app.core.config import Settings
from app.core.errors import AppError, unprocessable
from app.db.models import DuoQueueItem
from app.modules.listen import provider
from app.modules.rooms.catalogue import CATALOGUE
from app.modules.rooms.schemas import TrackInfo

PREFIX = "es:"


@dataclass(frozen=True, slots=True)
class Found:
    title: str
    artist: str
    duration_ms: int


def is_provider(track_id: str) -> bool:
    return track_id.startswith(PREFIX)


def unknown_track() -> AppError:
    return unprocessable("track_not_found", "That song isn't available.", {"trackId": "unknown"})


async def find(redis: Redis, settings: Settings, track_id: str) -> Found | None:
    """An Epidemic Sound song's details from a recent search; None for a catalogue id.
    Refused (403) wherever the provider isn't allowed."""
    if not is_provider(track_id):
        if track_id not in CATALOGUE.tracks:
            raise unknown_track()
        return None
    provider.ensure_music_allowed(settings)
    raw = track_id.removeprefix(PREFIX)
    track = await provider.cached_track(redis, raw) if provider.valid_track_id(raw) else None
    if track is None or track.duration_ms <= 0:
        raise unprocessable(
            "track_not_found", "Search for that song again.", {"trackId": "expired"}
        )
    return Found(
        title=track.title,
        artist=track.artist,
        duration_ms=track.duration_ms,
    )


def info(item: DuoQueueItem) -> TrackInfo:
    if is_provider(item.track_id):
        return TrackInfo(
            title=item.title or "",
            artist=item.artist or "",
            duration_ms=item.duration_ms or 0,
        )
    track = CATALOGUE.tracks[item.track_id]
    return TrackInfo(title=track.title, artist=track.artist, duration_ms=track.duration_ms)


def length_of(item: DuoQueueItem | None) -> int:
    if item is None:
        return 0
    if is_provider(item.track_id):
        return item.duration_ms or 0
    track = CATALOGUE.tracks.get(item.track_id)
    return track.duration_ms if track else 0
