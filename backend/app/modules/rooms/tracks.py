"""Track metadata and duration helpers for Duo queue entries."""

from __future__ import annotations

from app.db.models import DuoQueueItem
from app.modules.rooms.catalogue import CATALOGUE
from app.modules.rooms.schemas import TrackInfo


def info(item: DuoQueueItem) -> TrackInfo:
    if item.source == "itunes":
        return TrackInfo(
            title=item.title or "",
            artist=item.artist or "",
            duration_ms=min(item.duration_ms or 0, 30_000),
            artwork_url=item.artwork_url,
            link=item.link,
        )
    track = CATALOGUE.tracks[item.source_track_id]
    return TrackInfo(title=track.title, artist=track.artist, duration_ms=track.duration_ms)


def length_of(item: DuoQueueItem | None) -> int:
    if item is None:
        return 0
    if item.source == "itunes":
        return min(item.duration_ms or 0, 30_000)
    track = CATALOGUE.tracks.get(item.source_track_id)
    return track.duration_ms if track else 0
