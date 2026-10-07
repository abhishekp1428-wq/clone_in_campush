"""The activity content package: which questions exist, and what an answer may be.

``content.json`` is the app's ``frontend/src/data/duoActivities.json``, byte for
byte (``tests/activities/test_content.py`` fails when they differ: edit the
app's copy, then copy it here). The server reads only what it needs to pick
questions and check answers; the words are the app's to show. Track and film
ids come from the demo catalogue (``rooms/catalogue.py``).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from app.db.enums import ActivityKind, SelectionCategory
from app.modules.rooms.catalogue import CATALOGUE

PACKAGE: Final = Path(__file__).with_name("content.json")

HANGOUT_CATEGORIES: Final = ("where", "mood", "when")


@dataclass(frozen=True, slots=True)
class GuessMeQuestion:
    id: str
    # A profile answer: a selection category, or the intent.
    field: SelectionCategory | None


@dataclass(frozen=True, slots=True)
class Content:
    choice_rounds: dict[ActivityKind, int]
    choice_questions: dict[ActivityKind, tuple[str, ...]]
    guess_me_rounds: int
    guess_me_options: int
    guess_me_questions: tuple[GuessMeQuestion, ...]
    two_truths_statements: int
    statement_min: int
    statement_max: int
    written_questions: dict[ActivityKind, tuple[str, ...]]
    answer_min: int
    answer_max: int
    hangout_max_picks: int
    hangout_options: dict[str, tuple[str, ...]]
    bingo_items: tuple[str, ...]
    track_ids: tuple[str, ...]
    movie_options: int
    movie_max_rounds: int
    movie_ids: tuple[str, ...]


_GUESS_ME_FIELDS: Final[dict[str, SelectionCategory | None]] = {
    "firstHangout": SelectionCategory.HANGOUT,
    "campusRhythm": SelectionCategory.RHYTHM,
    "vibes": SelectionCategory.VIBE,
    "interests": SelectionCategory.INTEREST,
    "intention": None,
}


def _ids(items: list[dict[str, Any]]) -> tuple[str, ...]:
    return tuple(str(item["id"]) for item in items)


def load(path: Path = PACKAGE) -> Content:
    raw = json.loads(path.read_text(encoding="utf-8"))
    written = (raw["ourQuestions"], raw["campusMemory"])
    if len({(w["answerMin"], w["answerMax"]) for w in written}) != 1:
        raise ValueError("Our Questions and Campus Memories share their answer limits")
    return Content(
        choice_rounds={
            ActivityKind.THIS_OR_THAT: int(raw["thisOrThat"]["rounds"]),
            ActivityKind.WOULD_YOU_RATHER: int(raw["wouldYouRather"]["rounds"]),
        },
        choice_questions={
            ActivityKind.THIS_OR_THAT: _ids(raw["thisOrThat"]["questions"]),
            ActivityKind.WOULD_YOU_RATHER: _ids(raw["wouldYouRather"]["questions"]),
        },
        guess_me_rounds=int(raw["guessMe"]["rounds"]),
        guess_me_options=int(raw["guessMe"]["options"]),
        guess_me_questions=tuple(
            GuessMeQuestion(id=str(q["id"]), field=_GUESS_ME_FIELDS[q["field"]])
            for q in raw["guessMe"]["questions"]
        ),
        two_truths_statements=int(raw["twoTruths"]["statements"]),
        statement_min=int(raw["twoTruths"]["statementMin"]),
        statement_max=int(raw["twoTruths"]["statementMax"]),
        written_questions={
            ActivityKind.OUR_QUESTIONS: _ids(raw["ourQuestions"]["questions"]),
            ActivityKind.CAMPUS_MEMORY: _ids(raw["campusMemory"]["questions"]),
        },
        answer_min=int(raw["ourQuestions"]["answerMin"]),
        answer_max=int(raw["ourQuestions"]["answerMax"]),
        hangout_max_picks=int(raw["firstHangout"]["maxPicks"]),
        hangout_options={
            str(step["category"]): tuple(str(option["value"]) for option in step["options"])
            for step in raw["firstHangout"]["steps"]
        },
        bingo_items=_ids(raw["campusBingo"]["items"]),
        track_ids=tuple(CATALOGUE.tracks),
        movie_options=int(raw["moviePick"]["options"]),
        movie_max_rounds=int(raw["moviePick"]["maxRounds"]),
        movie_ids=tuple(CATALOGUE.films),
    )


CONTENT: Final = load()
