"""Shared move bookkeeping and refusals for the three board games."""

from __future__ import annotations

import itertools
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.db.models import ActivityRun
from app.modules.activities.rules.common import Answers, answer_invalid, not_your_part, side_of
from app.modules.activities.schemas import Answer, MoveAnswer, MoveOut


@dataclass(frozen=True, slots=True)
class Move:
    by: uuid.UUID
    at: int
    made_at: datetime


def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    order = run.content["order"]
    return uuid.UUID(str(order[0])), uuid.UUID(str(order[1]))


def move_key(n: int) -> str:
    return f"m{n}"


def moves_of(run: ActivityRun, answers: Answers) -> list[Move]:
    first, second = order_of(run)
    moves: list[Move] = []
    # Up to the first missing key: the engine is shared, so no one board's size caps it.
    for number in itertools.count(1):
        key = move_key(number)
        first_answer = answers.get((first, key))
        second_answer = answers.get((second, key))
        if first_answer is None and second_answer is None:
            break
        if first_answer is not None:
            by, payload = first, first_answer
        elif second_answer is not None:
            by, payload = second, second_answer
        else:
            break
        moves.append(
            Move(
                by=by,
                at=int(payload["at"]),
                made_at=datetime.fromisoformat(str(payload["madeAt"])),
            )
        )
    return moves


def clean_move(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    mover: uuid.UUID | None,
    problem: Callable[[int], str | None],
    now: datetime,
) -> dict[str, Any]:
    order = order_of(run)
    if viewer not in order:
        raise not_your_part()
    if not isinstance(answer, MoveAnswer):
        raise answer_invalid("answer", "wrong_type")
    stored = answers.get((viewer, round_key))
    if stored is not None:
        return {"at": answer.at, "madeAt": stored["madeAt"]}
    if mover != viewer:
        raise not_your_part()
    if round_key != move_key(len(moves_of(run, answers)) + 1):
        raise answer_invalid("roundKey", "unknown")
    reason = problem(answer.at)
    if reason is not None:
        raise answer_invalid("at", reason)
    return {"at": answer.at, "madeAt": now.isoformat()}


def move_outs(moves: Sequence[Move], viewer: uuid.UUID) -> list[MoveOut]:
    return [
        MoveOut(by=side_of(move.by, viewer), at=move.at, made_at=move.made_at) for move in moves
    ]
