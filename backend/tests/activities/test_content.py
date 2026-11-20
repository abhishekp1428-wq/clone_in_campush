"""One source of truth for activity content: the server's copy is the app's."""

from __future__ import annotations

import json
import re
import string
from pathlib import Path

from app.modules.activities.content import CONTENT, PACKAGE
from app.modules.rooms.catalogue import CATALOGUE

FRONTEND = Path(__file__).resolve().parents[3] / "frontend" / "src" / "data"


def test_the_servers_package_is_the_apps_byte_for_byte() -> None:
    app = (FRONTEND / "duoActivities.json").read_bytes()
    assert PACKAGE.read_bytes() == app, (
        "backend/app/modules/activities/content.json differs from "
        "frontend/src/data/duoActivities.json: copy the app's file over it"
    )


def test_song_swap_and_movie_pick_use_the_demo_catalogue() -> None:
    assert CONTENT.track_ids == tuple(CATALOGUE.tracks)
    assert CONTENT.movie_ids == tuple(CATALOGUE.films)
    assert "MOVIE_PICK_OPTIONS" not in (FRONTEND / "movies.ts").read_text(encoding="utf-8")
    assert CONTENT.movie_options == 4


def test_the_package_is_well_formed() -> None:
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    for section in ("thisOrThat", "wouldYouRather"):
        questions = raw[section]["questions"]
        assert len(questions) >= raw[section]["rounds"]
        assert all(len(q["options"]) == 2 for q in questions)
    every_id = (
        [
            item["id"]
            for section in (
                "thisOrThat",
                "wouldYouRather",
                "guessMe",
                "ourQuestions",
                "campusMemory",
                "whoMoreLikely",
            )
            for item in raw[section]["questions"]
        ]
        + [item["id"] for item in raw["campusBingo"]["items"]]
        + [item["id"] for item in raw["neverHaveIEver"]["statements"]]
    )
    assert len(every_id) == len(set(every_id))
    assert {step["category"] for step in raw["firstHangout"]["steps"]} == {"where", "mood", "when"}
    assert len(CONTENT.guess_me_questions) >= CONTENT.guess_me_rounds


KEBAB = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


def test_new_content_loads() -> None:
    assert (CONTENT.likely_rounds, len(CONTENT.likely_ids)) == (6, 24)
    assert (CONTENT.never_rounds, len(CONTENT.never_ids)) == (6, 30)
    for ids, prefix in ((CONTENT.likely_ids, "wml-"), (CONTENT.never_ids, "nhie-")):
        assert len(set(ids)) == len(ids)
        assert all(i.startswith(prefix) and KEBAB.fullmatch(i) for i in ids), ids
    assert CONTENT.name_rounds == 3
    assert (CONTENT.name_field_max, CONTENT.name_seconds, CONTENT.name_grace) == (40, 60, 30)
    letters = CONTENT.name_letters
    assert not {"Q", "X", "Z"} & set(letters)
    assert set(letters) <= set(string.ascii_uppercase)
    assert letters == "".join(sorted(set(letters)))
    assert len(letters) >= CONTENT.name_rounds
    assert (CONTENT.sps_wins, CONTENT.sps_max_rounds) == (3, 9)
    assert (CONTENT.cricket_legal_balls, CONTENT.cricket_max_balls) == (6, 16)


def test_new_lines_complete_their_sentence() -> None:
    """A prompt follows "Who's more likely to"; a statement follows "Never have I ever"."""
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    lines = [q["prompt"] for q in raw["whoMoreLikely"]["questions"]] + [
        s["text"] for s in raw["neverHaveIEver"]["statements"]
    ]
    for line in lines:
        assert line == line.strip(), line
        assert line[0].islower(), line
        assert not line.endswith((".", "!")), line
        assert not line.lower().startswith(("to ", "who", "never", "i ")), line
    starters = [q["starter"] for q in raw["whoMoreLikely"]["questions"]] + [
        s["starter"] for s in raw["neverHaveIEver"]["statements"]
    ]
    assert all(s == s.strip() and s for s in starters)
    assert len(set(starters)) == len(starters)
