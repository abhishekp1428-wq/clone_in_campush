"""Small server-owned song list used while provider search is a stub.

The post API accepts only a provider and a format-checked ID. It never accepts
client title or artist strings; metadata is taken from this server-owned list,
or kept as a neutral provider label for valid IDs outside the stub list.
"""

from __future__ import annotations

from app.modules.campus.schemas import CampusSongOut, CampusSongSelection

_SONGS: tuple[CampusSongOut, ...] = (
    CampusSongOut(
        source="itunes",
        id="1789012345",
        title="Window Seat",
        artist="Mira Vale",
        artwork_url=None,
        preview_url=None,
        link="https://music.apple.com/us/song/window-seat/1789012345",
    ),
    CampusSongOut(
        source="itunes",
        id="1789012346",
        title="After Class",
        artist="North Avenue",
        artwork_url=None,
        preview_url=None,
        link="https://music.apple.com/us/song/after-class/1789012346",
    ),
    CampusSongOut(
        source="itunes",
        id="1789012347",
        title="Small Hours",
        artist="Leena Grey",
        artwork_url=None,
        preview_url=None,
        link="https://music.apple.com/us/song/small-hours/1789012347",
    ),
    CampusSongOut(
        source="youtube",
        id="Z9q7k2LmP4x",
        title="Blue Skies",
        artist="Paper Planes",
        artwork_url=None,
        preview_url=None,
        link="https://www.youtube.com/watch?v=Z9q7k2LmP4x",
    ),
    CampusSongOut(
        source="youtube",
        id="bA3nM8cT2Qv",
        title="Campus Lights",
        artist="The Common Room",
        artwork_url=None,
        preview_url=None,
        link="https://www.youtube.com/watch?v=bA3nM8cT2Qv",
    ),
)


def search_songs(query: str = "") -> list[CampusSongOut]:
    needle = query.casefold().strip()
    if not needle:
        return list(_SONGS)
    return [song for song in _SONGS if needle in f"{song.title} {song.artist}".casefold()]


def cached_song(selection: CampusSongSelection) -> CampusSongOut:
    """Return trusted cached metadata, never display text sent by the client."""
    for song in _SONGS:
        if song.source == selection.source and song.id == selection.id:
            return song
    if selection.source == "itunes":
        return CampusSongOut(
            source=selection.source,
            id=selection.id,
            title="Song from Apple Music",
            artist="Apple Music",
            artwork_url=None,
            preview_url=None,
            link=f"https://music.apple.com/search?term={selection.id}",
        )
    return CampusSongOut(
        source=selection.source,
        id=selection.id,
        title="Song from YouTube",
        artist="YouTube",
        artwork_url=None,
        preview_url=None,
        link=f"https://www.youtube.com/watch?v={selection.id}",
    )
