"""Curated Music Engine queries shown when the Campus picker opens."""

from dataclasses import dataclass


@dataclass(frozen=True)
class MusicBrowseSection:
    id: str
    title: str
    query: str


MUSIC_BROWSE_SECTIONS = (
    MusicBrowseSection("trending-india", "Trending in India", "trending songs India"),
    MusicBrowseSection("bollywood", "Bollywood", "Bollywood hits"),
    MusicBrowseSection("chill", "Chill", "chill songs"),
    MusicBrowseSection("punjabi", "Punjabi", "Punjabi hits"),
)

MUSIC_BROWSE_TRACK_LIMIT = 15
