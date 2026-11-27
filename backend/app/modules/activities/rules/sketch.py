"""Rough Sketch rules: one private word, one drawing, and up to three guesses."""

from __future__ import annotations

import json
import unicodedata
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.content import CONTENT, PRIVATE, Content
from app.modules.activities.rules.common import (
    Answers,
    Rand,
    answer_invalid,
    clean_text,
    not_ready,
    not_your_part,
    side_of,
)
from app.modules.activities.schemas import (
    Answer,
    SketchAnswer,
    SketchGuessOut,
    SketchRunOut,
    StrokeOut,
    WordGuessAnswer,
)
from app.modules.duos.lifecycle import partner_of

SKETCH_KEY: Final = "sketch"


@dataclass(frozen=True, slots=True)
class SketchLimits:
    max_points: int
    max_coordinate: int
    draw_ms: int
    max_bytes: int

    @classmethod
    def from_content(cls, content: Content) -> SketchLimits:
        return cls(
            max_points=content.sketch_max_points,
            max_coordinate=content.sketch_max_coordinate,
            draw_ms=content.sketch_draw_seconds * 1000,
            max_bytes=content.sketch_max_bytes,
        )


LIMITS: Final = SketchLimits.from_content(CONTENT)


def check_strokes(
    strokes: Sequence[Sequence[Sequence[int]]], limits: SketchLimits
) -> list[list[list[int]]]:
    if sum(len(stroke) for stroke in strokes) > limits.max_points:
        raise answer_invalid("strokes", "too_many_points")

    for stroke in strokes:
        for point in stroke:
            x, y, _ = point
            if not 0 <= x <= limits.max_coordinate or not 0 <= y <= limits.max_coordinate:
                raise answer_invalid("strokes", "out_of_bounds")

    previous_time: int | None = None
    for stroke in strokes:
        for point in stroke:
            t = point[2]
            if t < 0 or t > limits.draw_ms or (previous_time is not None and t < previous_time):
                raise answer_invalid("strokes", "time")
            previous_time = t

    plain = [[list(point) for point in stroke] for stroke in strokes]
    if len(json.dumps(plain, separators=(",", ":"))) > limits.max_bytes:
        raise answer_invalid("strokes", "too_large")
    return plain


def fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    without_marks = "".join(char for char in decomposed if not unicodedata.combining(char))
    return "".join(char for char in without_marks.casefold() if "a" <= char <= "z")


# A shorter "singular" (the "bu" of "Bus") is a stump, not a guess at the word.
MIN_SINGULAR: Final = 3


def _is_plural_of(plural: str, singular: str) -> bool:
    if len(singular) < MIN_SINGULAR:
        return False
    if plural == singular + "s" or plural == singular + "es":
        return True
    return singular.endswith("y") and plural == singular[:-1] + "ies"


def matches(guess: str, word: str) -> bool:
    folded_guess = fold(guess)
    folded_word = fold(word)
    if not folded_guess or not folded_word:
        return False
    return (
        folded_guess == folded_word
        or _is_plural_of(folded_guess, folded_word)
        or _is_plural_of(folded_word, folded_guess)
    )


def _word_key(word: str) -> str:
    return word.casefold().replace(" ", "")


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]], *, rand: Rand
) -> dict[str, Any]:
    drawn = {_word_key(str(content["word"])) for content in earlier if "word" in content}
    pool = [word for word in PRIVATE.sketch_words if _word_key(word) not in drawn]
    if not pool:
        pool = list(PRIVATE.sketch_words)
    return {
        "drawer": str(viewer),
        "guesser": str(partner_of(match, viewer)),
        "word": pool[rand(len(pool))],
    }


def roles_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    return uuid.UUID(str(run.content["drawer"])), uuid.UUID(str(run.content["guesser"]))


def guesses_of(run: ActivityRun, answers: Answers) -> list[str]:
    _, guesser = roles_of(run)
    guesses: list[str] = []
    for number in range(1, CONTENT.sketch_guesses + 1):
        stored = answers.get((guesser, f"g{number}"))
        if stored is None:
            break
        guesses.append(str(stored["text"]))
    return guesses


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    drawer, guesser = roles_of(run)
    if viewer not in (drawer, guesser):
        raise not_your_part()
    if not isinstance(answer, (SketchAnswer, WordGuessAnswer)):
        raise answer_invalid("answer", "wrong_type")

    if (viewer, round_key) in answers:
        if isinstance(answer, SketchAnswer):
            return {"strokes": check_strokes([stroke.points for stroke in answer.strokes], LIMITS)}
        return {
            "text": clean_text(
                answer.text,
                minimum=1,
                maximum=40,
                field="text",
                lines=False,
            )
        }

    if isinstance(answer, SketchAnswer):
        if viewer != drawer:
            raise not_your_part()
        if round_key != SKETCH_KEY:
            raise answer_invalid("roundKey", "unknown")
        return {"strokes": check_strokes([stroke.points for stroke in answer.strokes], LIMITS)}

    if viewer != guesser:
        raise not_your_part()
    if (drawer, SKETCH_KEY) not in answers:
        raise not_ready()
    guesses = guesses_of(run, answers)
    if round_key != f"g{len(guesses) + 1}":
        raise answer_invalid("roundKey", "unknown")
    return {
        "text": clean_text(
            answer.text,
            minimum=1,
            maximum=40,
            field="text",
            lines=False,
        )
    }


def finished(run: ActivityRun, answers: Answers) -> bool:
    drawer, _ = roles_of(run)
    if (drawer, SKETCH_KEY) not in answers:
        return False
    guesses = guesses_of(run, answers)
    word = str(run.content["word"])
    return len(guesses) >= CONTENT.sketch_guesses or any(matches(guess, word) for guess in guesses)


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    drawer, guesser = roles_of(run)
    if finished(run, answers):
        return None
    if (drawer, SKETCH_KEY) not in answers:
        return drawer
    return guesser


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    guesses = guesses_of(run, answers)
    word = str(run.content["word"])
    return {
        "guessed": any(matches(guess, word) for guess in guesses),
        "tries": len(guesses),
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
    *,
    listed: bool,
) -> SketchRunOut:
    drawer, _ = roles_of(run)
    completed = run.status is ActivityRunStatus.COMPLETED
    ended = bool(base["ended"])
    word = str(run.content["word"])
    has_drawing = (drawer, SKETCH_KEY) in answers

    strokes: list[StrokeOut] | None = None
    if has_drawing and not listed:
        stored_strokes = answers[(drawer, SKETCH_KEY)]["strokes"]
        strokes = [StrokeOut(points=points) for points in stored_strokes]

    guesses = [
        SketchGuessOut(text=text, right=matches(text, word)) for text in guesses_of(run, answers)
    ]
    if not completed:
        shown_word: str | None = word if viewer == drawer else None
        guessed: bool | None = None
        current_mover = mover(run, answers)
        turn = side_of(current_mover, viewer) if current_mover is not None else None
    else:
        shown_word = word
        guessed = None if ended else any(guess.right for guess in guesses)
        turn = None

    return SketchRunOut(
        **base,
        kind="rough_sketch",
        drawer=side_of(drawer, viewer),
        word=shown_word,
        has_drawing=has_drawing,
        strokes=strokes,
        guesses=guesses,
        turn=turn,
        guessed=guessed,
    )
