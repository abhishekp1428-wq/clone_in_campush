"""Book Cricket: open a book anywhere; the last digit of the left page is the ball
(0 out, 2/4/6 runs, 8 a no-ball worth 1 that isn't a legal ball; the out ball is a
legal ball, as in cricket). The starter bats
first, the other chases. A member's balls are rounds ``b1``, ``b2``… of their own;
the server opens the page (``page = 2 * rand(199) + 2``) and stores ``{"page": n}``.
Nothing is sealed: both see every ball at once."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Final, Literal

from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT
from app.modules.activities.rules.common import (
    Answers,
    Rand,
    answer_invalid,
    not_your_part,
)
from app.modules.activities.schemas import Answer, BallAnswer

Result = Literal["runs", "noBall", "out"]

PAGES: Final = 199  # left pages 2, 4 … 398


@dataclass(frozen=True, slots=True)
class Ball:
    page: int
    result: Result
    runs: int


@dataclass(frozen=True, slots=True)
class InningsState:
    balls: list[Ball]
    total: int
    legal_balls: int  # every ball but a no-ball, the out ball included
    out: bool
    done: bool


def ball_of(page: int) -> tuple[Result, int]:
    """What the last digit of ``page`` is worth: ``(result, runs)``."""
    digit = page % 10
    if digit == 0:
        return "out", 0
    if digit == 8:
        return "noBall", 1
    return "runs", digit


def innings_of(
    pages: Sequence[int], *, legal: int, max_balls: int, target: int | None
) -> InningsState:
    """An innings from the pages opened so far. It ends on an out, ``legal`` legal balls,
    ``max_balls`` balls, or (a chase) reaching ``target``, the runs needed to win.
    Pages after it ended are ignored."""
    balls: list[Ball] = []
    total = legal_balls = 0
    out = done = False
    for page in pages:
        if done:
            break
        result, runs = ball_of(page)
        balls.append(Ball(page, result, runs))
        total += runs
        if result == "out":
            out = True
        if result != "noBall":
            legal_balls += 1
        done = (
            out
            or legal_balls >= legal
            or len(balls) >= max_balls
            or (target is not None and total >= target)
        )
    return InningsState(balls, total, legal_balls, out, done)


def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    starter, other = (uuid.UUID(str(member)) for member in run.content["order"])
    return starter, other


def key_of(n: int) -> str:
    return f"b{n}"


def pages_of(member: uuid.UUID, answers: Answers) -> list[int]:
    pages: list[int] = []
    while (member, key_of(len(pages) + 1)) in answers:
        pages.append(int(answers[(member, key_of(len(pages) + 1))]["page"]))
    return pages


def innings(run: ActivityRun, answers: Answers) -> tuple[InningsState, InningsState | None]:
    """The first innings, and the chase once the first is over."""
    starter, other = order_of(run)
    first = innings_of(
        pages_of(starter, answers),
        legal=CONTENT.cricket_legal_balls,
        max_balls=CONTENT.cricket_max_balls,
        target=None,
    )
    if not first.done:
        return first, None
    second = innings_of(
        pages_of(other, answers),
        legal=CONTENT.cricket_legal_balls,
        max_balls=CONTENT.cricket_max_balls,
        target=target_of(first),
    )
    return first, second


def target_of(first: InningsState) -> int:
    """Runs the chaser needs to win."""
    return first.total + 1


def batting(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    """Who bats now, or None once both innings are done."""
    starter, other = order_of(run)
    _, second = innings(run, answers)
    if second is None:
        return starter
    return None if second.done else other


def finished(run: ActivityRun, answers: Answers) -> bool:
    return batting(run, answers) is None


def totals_of(run: ActivityRun, answers: Answers) -> dict[uuid.UUID, int]:
    starter, other = order_of(run)
    first, second = innings(run, answers)
    return {starter: first.total, other: second.total if second else 0}


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    rand: Rand,
) -> dict[str, Any]:
    if viewer not in order_of(run):
        raise not_your_part()
    if not isinstance(answer, BallAnswer):
        raise answer_invalid("answer", "wrong_type")
    stored = answers.get((viewer, round_key))
    if stored is not None:  # a retried command: the ball already opened stands
        return dict(stored)
    who = batting(run, answers)
    if who is not None and who != viewer:
        raise not_your_part()
    if who is None or round_key != key_of(len(pages_of(viewer, answers)) + 1):
        raise answer_invalid("roundKey", "unknown")
    return {"page": 2 * rand(PAGES) + 2}


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    starter, other = order_of(run)
    total = totals_of(run, answers)
    mine, theirs = total[starter], total[other]
    winner = None if mine == theirs else (starter if mine > theirs else other)
    return {
        "winner": str(winner) if winner else None,
        "score": {str(member): runs for member, runs in total.items()},
    }
