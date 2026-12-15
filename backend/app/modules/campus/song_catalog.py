"""Deterministic Campus song data used only by tests and an unset engine URL."""

from __future__ import annotations

from app.modules.campus.schemas import CampusSongMetadata

_SONGS: tuple[CampusSongMetadata, ...] = (
    CampusSongMetadata(
        source="itunes",
        id="1789012345",
        title="Window Seat",
        artist="Mira Vale",
        artwork_url=None,
        preview_url="https://example.test/window-seat.mp3",
        link="https://music.apple.com/us/song/window-seat/1789012345",
        duration_sec=180,
    ),
    CampusSongMetadata(
        source="itunes",
        id="1789012346",
        title="After Class",
        artist="North Avenue",
        artwork_url=None,
        preview_url="https://example.test/after-class.mp3",
        link="https://music.apple.com/us/song/after-class/1789012346",
        duration_sec=180,
    ),
    CampusSongMetadata(
        source="itunes",
        id="1789012347",
        title="Small Hours",
        artist="Leena Grey",
        artwork_url=None,
        preview_url="https://example.test/small-hours.mp3",
        link="https://music.apple.com/us/song/small-hours/1789012347",
        duration_sec=180,
    ),
)


def search_songs(query: str = "") -> list[CampusSongMetadata]:
    needle = query.casefold().strip()
    if not needle:
        return list(_SONGS)
    return [song for song in _SONGS if needle in f"{song.title} {song.artist}".casefold()]


def resolve_song(source: str, song_id: str) -> CampusSongMetadata | None:
    return next((song for song in _SONGS if song.source == source and song.id == song_id), None)
