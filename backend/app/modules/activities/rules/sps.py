"""Stone Paper Scissors: rounds ``r1``, ``r2``… one at a time. Only the latest round
is answerable; it reveals once both have thrown. A tie round counts toward the cap
but not the score. The run ends when a side reaches ``sps_wins`` or the last round
is revealed."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any, Final

from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT
from app.modules.activities.rules.common import (
    Answers,
    answer_invalid,
    answered,
    not_your_part,
)
from app.modules.activities.schemas import Answer, ThrowAnswer

# What each throw beats.
BEATS: Final = {"stone": "scissors", "paper": "stone", "scissors": "paper"}


def members_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    low, high = (uuid.UUID(str(member)) for member in run.content["members"])
    return low, high


def _winner(a: uuid.UUID, b: uuid.UUID, answers: Answers, key: str) -> uuid.UUID | None:
    mine, theirs = answers[(a, key)]["throw"], answers[(b, key)]["throw"]
    if mine == theirs:
        return None
    return a if BEATS[mine] == theirs else b


def revealed_rounds(
    members: Sequence[uuid.UUID], answers: Answers
) -> list[tuple[str, uuid.UUID | None]]:
    """The rounds both have thrown in, in order, each with who won it (None: a tie)."""
    a, b = members
    rounds: list[tuple[str, uuid.UUID | None]] = []
    for n in range(1, CONTENT.sps_max_rounds + 1):
        key = f"r{n}"
        if not (answered(answers, a, key) and answered(answers, b, key)):
            break
        rounds.append((key, _winner(a, b, answers, key)))
    return rounds


def score_of(members: Sequence[uuid.UUID], answers: Answers) -> dict[uuid.UUID, int]:
    won = [winner for _, winner in revealed_rounds(members, answers)]
    return {member: sum(1 for winner in won if winner == member) for member in members}


def finished(members: Sequence[uuid.UUID], answers: Answers) -> bool:
    return (
        max(score_of(members, answers).values()) >= CONTENT.sps_wins
        or len(revealed_rounds(members, answers)) >= CONTENT.sps_max_rounds
    )


def keys(members: Sequence[uuid.UUID], answers: Answers) -> list[str]:
    """``r1`` to the round in play (one past the revealed ones, while unfinished)."""
    count = len(revealed_rounds(members, answers))
    if not finished(members, answers):
        count += 1
    return [f"r{n}" for n in range(1, count + 1)]


def clean(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers
) -> dict[str, Any]:
    members = members_of(run)
    if viewer not in members:
        raise not_your_part()
    # A round already thrown in is only checked again for a retried command.
    if (viewer, round_key) not in answers and (
        finished(members, answers) or round_key != keys(members, answers)[-1]
    ):
        raise answer_invalid("roundKey", "unknown")
    if not isinstance(answer, ThrowAnswer):
        raise answer_invalid("answer", "wrong_type")
    return {"throw": answer.throw}


def outcome(members: Sequence[uuid.UUID], answers: Answers) -> dict[str, Any]:
    score = score_of(members, answers)
    a, b = members
    winner = None if score[a] == score[b] else (a if score[a] > score[b] else b)
    return {
        "winner": str(winner) if winner else None,
        "score": {str(member): points for member, points in score.items()},
    }
