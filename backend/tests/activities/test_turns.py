"""Pure tests for the shared turn-based move engine."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest

from app.core.errors import AppError
from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.rules.common import Answers
from app.modules.activities.rules.turns import (
    Move,
    clean_move,
    move_key,
    move_outs,
    moves_of,
    order_of,
)
from app.modules.activities.schemas import ChoiceAnswer, MoveAnswer, MoveOut

A = uuid.UUID("00000000-0000-0000-0000-00000000000a")
B = uuid.UUID("00000000-0000-0000-0000-00000000000b")
C = uuid.UUID("00000000-0000-0000-0000-00000000000c")
T = "2026-11-21T18:00:00+00:00"
NOW = datetime(2026, 11, 21, 18, 5, tzinfo=UTC)


def _run() -> ActivityRun:
    return ActivityRun(kind=ActivityKind.TIC_TAC_TOE, content={"order": [str(A), str(B)]})


def _answers() -> dict[tuple[uuid.UUID, str], dict[str, Any]]:
    return {
        (A, "m1"): {"at": 4, "madeAt": T},
        (B, "m2"): {"at": 0, "madeAt": T},
        (A, "m4"): {"at": 8, "madeAt": T},
    }


def _assert_error(error: AppError, status: int, code: str, fields: dict[str, str] | None) -> None:
    assert (error.status, error.code, error.fields) == (status, code, fields)


def test_order_and_keys() -> None:
    assert order_of(_run()) == (A, B)
    assert move_key(3) == "m3"


def test_moves_come_in_key_order_and_stop_at_a_gap() -> None:
    moves = moves_of(_run(), _answers())
    assert moves == [Move(A, 4, datetime.fromisoformat(T)), Move(B, 0, datetime.fromisoformat(T))]


def test_moves_are_not_capped_by_any_one_board() -> None:
    # The engine is shared; no board's size (Dots & Boxes' 40) limits how far it reads.
    answers: Answers = {
        (A if n % 2 else B, move_key(n)): {"at": 0, "madeAt": T} for n in range(1, 51)
    }
    assert len(moves_of(_run(), answers)) == 50


def test_clean_move_refuses_in_order() -> None:
    run = _run()
    answers: Answers = {(A, "m1"): {"at": 4, "madeAt": T}}
    answer = MoveAnswer(type="move", at=4)

    with pytest.raises(AppError) as caught:
        clean_move(run, C, "m2", answer, answers, mover=B, problem=lambda at: None, now=NOW)
    _assert_error(caught.value, 409, "not_your_part", None)

    with pytest.raises(AppError) as caught:
        clean_move(
            run,
            B,
            "m2",
            ChoiceAnswer(type="choice", choice=0),
            answers,
            mover=B,
            problem=lambda at: None,
            now=NOW,
        )
    _assert_error(caught.value, 422, "answer_invalid", {"answer": "wrong_type"})

    with pytest.raises(AppError) as caught:
        clean_move(run, A, "m2", answer, answers, mover=B, problem=lambda at: None, now=NOW)
    _assert_error(caught.value, 409, "not_your_part", None)

    with pytest.raises(AppError) as caught:
        clean_move(run, B, "m3", answer, answers, mover=B, problem=lambda at: None, now=NOW)
    _assert_error(caught.value, 422, "answer_invalid", {"roundKey": "unknown"})

    with pytest.raises(AppError) as caught:
        clean_move(run, B, "m2", answer, answers, mover=B, problem=lambda at: "taken", now=NOW)
    _assert_error(caught.value, 422, "answer_invalid", {"at": "taken"})

    assert clean_move(
        run,
        B,
        "m2",
        answer,
        answers,
        mover=B,
        problem=lambda at: None,
        now=NOW,
    ) == {"at": 4, "madeAt": NOW.isoformat()}


def test_a_retried_move_is_compared_not_replayed() -> None:
    run = _run()
    answers: Answers = {(A, "m1"): {"at": 4, "madeAt": T}}
    for mover in (B, None):
        same = clean_move(
            run,
            A,
            "m1",
            MoveAnswer(type="move", at=4),
            answers,
            mover=mover,
            problem=lambda at: "taken",
            now=NOW,
        )
        changed = clean_move(
            run,
            A,
            "m1",
            MoveAnswer(type="move", at=0),
            answers,
            mover=mover,
            problem=lambda at: "taken",
            now=NOW,
        )
        assert same == {"at": 4, "madeAt": T}
        assert changed == {"at": 0, "madeAt": T}


def test_move_outs_are_from_the_viewers_side() -> None:
    assert move_outs(moves_of(_run(), _answers()), B) == [
        MoveOut(by="them", at=4, made_at=datetime.fromisoformat(T)),
        MoveOut(by="me", at=0, made_at=datetime.fromisoformat(T)),
    ]
