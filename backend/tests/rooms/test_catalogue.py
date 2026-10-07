"""One source of truth for the demo catalogue: the server's copy is the app's."""

from __future__ import annotations

import json
from pathlib import Path

from app.modules.rooms.catalogue import CATALOGUE, PACKAGE

FRONTEND = Path(__file__).resolve().parents[3] / "frontend" / "src" / "data"


def test_the_servers_catalogue_is_the_apps_byte_for_byte() -> None:
    app = (FRONTEND / "demoCatalogue.json").read_bytes()
    assert PACKAGE.read_bytes() == app, (
        "backend/app/modules/rooms/catalogue.json differs from "
        "frontend/src/data/demoCatalogue.json: copy the app's file over it"
    )


def test_the_catalogue_is_well_formed() -> None:
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    ids = [t["id"] for t in raw["tracks"]] + [m["id"] for m in raw["movies"]]
    assert len(ids) == len(set(ids))
    assert all(track.duration_ms > 0 for track in CATALOGUE.tracks.values())
    assert all(film.screening_ms > 0 for film in CATALOGUE.films.values())
    assert set(CATALOGUE.starter_queue) <= set(CATALOGUE.tracks)
    # Nothing in it is meant to profile a student (the simulated partner's "leans" are gone).
    assert "leans" not in PACKAGE.read_text(encoding="utf-8")
