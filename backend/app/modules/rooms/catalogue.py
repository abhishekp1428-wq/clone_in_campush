"""The demo catalogue: fictional tracks and films, made in the browser.

``catalogue.json`` is the app's ``frontend/src/data/demoCatalogue.json``, byte for
byte (``tests/rooms/test_catalogue.py`` fails when they differ: edit the app's
copy, then copy it here). The server keeps ids, titles and lengths: enough to
check what students pick and to know where a track or a screening ends.
Nothing is licensed or streamed (decision D5).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Final

PACKAGE: Final = Path(__file__).with_name("catalogue.json")


@dataclass(frozen=True, slots=True)
class Track:
    id: str
    title: str
    artist: str
    duration_ms: int


@dataclass(frozen=True, slots=True)
class Film:
    id: str
    title: str
    screening_ms: int


@dataclass(frozen=True, slots=True)
class Catalogue:
    tracks: dict[str, Track]
    films: dict[str, Film]
    starter_queue: tuple[str, ...]


def load(path: Path = PACKAGE) -> Catalogue:
    raw = json.loads(path.read_text(encoding="utf-8"))
    tracks = {
        str(t["id"]): Track(
            id=str(t["id"]),
            title=str(t["title"]),
            artist=str(t["artist"]),
            duration_ms=int(t["durationMs"]),
        )
        for t in raw["tracks"]
    }
    films = {
        str(m["id"]): Film(
            id=str(m["id"]), title=str(m["title"]), screening_ms=int(m["screeningMs"])
        )
        for m in raw["movies"]
    }
    starter = tuple(str(track) for track in raw["starterQueue"])
    if any(track not in tracks for track in starter):
        raise ValueError("The starter queue names a track the catalogue doesn't have")
    return Catalogue(tracks=tracks, films=films, starter_queue=starter)


CATALOGUE: Final = load()
