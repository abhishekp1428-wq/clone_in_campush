"""One source of truth for activity content: the server's copy is the app's."""

from __future__ import annotations

import json
import re
from pathlib import Path

from app.modules.activities.content import CONTENT, PACKAGE

FRONTEND = Path(__file__).resolve().parents[3] / "frontend" / "src" / "data"


def test_the_servers_package_is_the_apps_byte_for_byte() -> None:
    app = (FRONTEND / "duoActivities.json").read_bytes()
    assert PACKAGE.read_bytes() == app, (
        "backend/app/modules/activities/content.json differs from "
        "frontend/src/data/duoActivities.json: copy the app's file over it"
    )


def _catalogue_ids(file: str, prefix: str) -> tuple[str, ...]:
    source = (FRONTEND / file).read_text(encoding="utf-8")
    return tuple(re.findall(rf'\bid: "({prefix}-[a-z0-9-]+)"', source))


def test_song_swap_and_movie_pick_use_the_demo_catalogues_ids() -> None:
    assert _catalogue_ids("music.ts", "trk") == CONTENT.track_ids
    assert _catalogue_ids("movies.ts", "mov") == CONTENT.movie_ids
    assert "MOVIE_PICK_OPTIONS = 4" in (FRONTEND / "movies.ts").read_text(encoding="utf-8")
    assert CONTENT.movie_options == 4


def test_the_package_is_well_formed() -> None:
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    for section in ("thisOrThat", "wouldYouRather"):
        questions = raw[section]["questions"]
        assert len(questions) >= raw[section]["rounds"]
        assert all(len(q["options"]) == 2 for q in questions)
    every_id = [
        item["id"]
        for section in ("thisOrThat", "wouldYouRather", "guessMe", "ourQuestions", "campusMemory")
        for item in raw[section]["questions"]
    ] + [item["id"] for item in raw["campusBingo"]["items"]]
    assert len(every_id) == len(set(every_id))
    assert {step["category"] for step in raw["firstHangout"]["steps"]} == {"where", "mood", "when"}
    assert len(CONTENT.guess_me_questions) >= CONTENT.guess_me_rounds
