"""Quiz Battle: seven questions, each on your own clock (``clocked``): opening one
shows it and starts your 15 seconds. A right answer is worth 10, and up to 5 more for
speed (one less for every 3 seconds taken); a wrong or late one is worth nothing. A
question is revealed, with the right option, once both have answered it, so neither of
you learns an answer the other could still use.

From Abhishek's Campus Games (questions and timing), played on the Duo's own clock."""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta
from typing import Any, Final, Literal

from app.db.models import ActivityRun
from app.modules.activities.rules import clocked
from app.modules.activities.rules.common import (
    Answers,
    answer_invalid,
    not_your_part,
    unplayed_first,
)
from app.modules.activities.rules.quiz_bank import BANK, BY_ID, Question
from app.modules.activities.schemas import (
    Answer,
    NameTotalsOut,
    QuizAnswer,
    QuizQuestionOut,
    QuizRoundOut,
    QuizRunOut,
    Side,
)

ROUNDS: Final = 7
SECONDS: Final = 15
# A slow network's allowance: an answer within this past the clock still counts.
GRACE: Final = 2
RIGHT: Final = 10
SPEED: Final = 5


def new_content(
    match_id: uuid.UUID,
    members: tuple[uuid.UUID, uuid.UUID],
    earlier: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """Seven questions, ones this Duo hasn't had first."""
    played = [q for content in earlier for q in content.get("questions", [])]
    order = unplayed_first([q["id"] for q in BANK], f"quiz:{match_id}", played)
    return {"members": [str(m) for m in members], "questions": order[:ROUNDS]}


def _question(run: ActivityRun, n: int) -> Question:
    return BY_ID[str(run.content["questions"][n - 1])]


def points_for(question: Question, choice: int, taken: timedelta) -> int:
    if choice != question["correct"]:
        return 0
    return RIGHT + max(0, SPEED - int(taken.total_seconds() // 3))


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    if viewer not in clocked.members_of(run.content):
        raise not_your_part()
    n, opening = clocked.parse(key, ROUNDS)
    if opening:
        return clocked.clean_open(viewer, n, answer, answers, now)
    if not isinstance(answer, QuizAnswer):
        raise answer_invalid("answer", "wrong_type")
    stored = answers.get((viewer, key))
    if stored is not None:
        # A retried command: what was stored stands if it's the same pick (points
        # depend on when it first came in, so they're never worked out again).
        sent = stored.get("submitted") if stored.get("late") else stored.get("choice")
        same = (-1 if sent is None else sent) == answer.choice
        return dict(stored) if same else {"choice": answer.choice}
    clocked.require_open(viewer, n, answers)
    taken = now - clocked.opened_at(viewer, n, answers)
    if taken > timedelta(seconds=SECONDS + GRACE):
        return {"choice": None, "points": 0, "late": True, "submitted": answer.choice}
    if answer.choice == -1:
        return {"choice": None, "points": 0, "late": False}
    return {
        "choice": answer.choice,
        "points": points_for(_question(run, n), answer.choice, taken),
        "late": False,
    }


def totals_of(members: Sequence[uuid.UUID], answers: Answers) -> dict[uuid.UUID, int]:
    total = dict.fromkeys(members, 0)
    for n in clocked.revealed(members, answers, ROUNDS):
        for member in members:
            total[member] += int(answers[(member, clocked.round_key(n))]["points"])
    return total


def finished(run: ActivityRun, answers: Answers) -> bool:
    return clocked.finished(clocked.members_of(run.content), answers, ROUNDS)


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    members = clocked.members_of(run.content)
    total = totals_of(members, answers)
    a, b = members
    winner = None if total[a] == total[b] else (a if total[a] > total[b] else b)
    return {
        "winner": None if winner is None else str(winner),
        "score": {str(member): points for member, points in total.items()},
    }


def _shown(question: Question) -> QuizQuestionOut:
    return QuizQuestionOut(
        category=question["category"], prompt=question["prompt"], options=question["options"]
    )


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> QuizRunOut:
    members = (viewer, partner)
    rounds: list[QuizRoundOut] = []
    for n in clocked.revealed(members, answers, ROUNDS):
        key = clocked.round_key(n)
        question = _question(run, n)
        mine, theirs = answers[(viewer, key)], answers[(partner, key)]
        rounds.append(
            QuizRoundOut(
                question=_shown(question),
                correct=question["correct"],
                mine=mine.get("choice"),
                theirs=theirs.get("choice"),
                mine_points=int(mine["points"]),
                theirs_points=int(theirs["points"]),
            )
        )
    sealed, partner_answered = clocked.sealed_and_waiting(viewer, partner, answers, ROUNDS)
    open_n = clocked.open_round(viewer, answers, ROUNDS)
    total = totals_of(members, answers)
    done = clocked.finished(members, answers, ROUNDS) and "ended" not in (run.outcome or {})
    winner: Side | Literal["draw"] | None = None
    if done:
        winner = (
            "draw"
            if total[viewer] == total[partner]
            else ("me" if total[viewer] > total[partner] else "them")
        )
    return QuizRunOut(
        **base,
        kind="quiz_battle",
        rounds_total=ROUNDS,
        seconds=SECONDS,
        open_round=open_n,
        open_question=None if open_n is None else _shown(_question(run, open_n)),
        opened_at=None if open_n is None else clocked.opened_at(viewer, open_n, answers),
        rounds=rounds,
        sealed=sealed,
        partner_answered=partner_answered,
        totals=NameTotalsOut(mine=total[viewer], theirs=total[partner]),
        winner=winner,
    )
