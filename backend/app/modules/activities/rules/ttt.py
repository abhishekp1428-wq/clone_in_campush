"""Tic-tac-toe rules: two players take turns on a 3x3 board through the shared
turn engine (``turns``); three in a line wins, and a full board with no line is a
draw. X opens, and the players swap who's X every game (Ruling 25)."""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.rules import turns
from app.modules.activities.rules.common import Answers, side_of
from app.modules.activities.schemas import Answer, Side, TttRunOut
from app.modules.duos.lifecycle import partner_of

LINES: Final[tuple[tuple[int, int, int], ...]] = (
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 8),
    (0, 3, 6),
    (1, 4, 7),
    (2, 5, 8),
    (0, 4, 8),
    (2, 4, 6),
)


@dataclass(frozen=True, slots=True)
class TttState:
    board: list[uuid.UUID | None]
    line: tuple[int, int, int] | None
    winner: uuid.UUID | None
    finished: bool
    mover: uuid.UUID | None


def replay(order: tuple[uuid.UUID, uuid.UUID], cells: Sequence[int]) -> TttState:
    board: list[uuid.UUID | None] = [None] * 9
    for number, cell in enumerate(cells):
        board[cell] = order[number % 2]
        for line in LINES:
            owner = board[line[0]]
            if owner is not None and board[line[1]] == owner and board[line[2]] == owner:
                return TttState(board, line, owner, True, None)
        if number == 8:
            return TttState(board, None, None, True, None)

    return TttState(board, None, None, False, order[len(cells) % 2])


def _state(run: ActivityRun, answers: Answers) -> TttState:
    moves = turns.moves_of(run, answers)
    return replay(turns.order_of(run), [move.at for move in moves])


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    other = partner_of(match, viewer)
    if not earlier:
        return {"order": [str(viewer), str(other)]}
    x = uuid.UUID(str(earlier[-1]["order"][1]))
    return {"order": [str(x), str(partner_of(match, x))]}


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    state = _state(run, answers)

    def problem(at: int) -> str | None:
        if at > 8:
            return "out_of_range"
        if state.board[at] is not None:
            return "taken"
        return None

    return turns.clean_move(
        run,
        viewer,
        round_key,
        answer,
        answers,
        mover=state.mover,
        problem=problem,
        now=now,
    )


def finished(run: ActivityRun, answers: Answers) -> bool:
    return _state(run, answers).finished


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    return _state(run, answers).mover


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    state = _state(run, answers)
    return {
        "winner": None if state.winner is None else str(state.winner),
        "line": None if state.line is None else list(state.line),
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> TttRunOut:
    order = turns.order_of(run)
    moves = turns.moves_of(run, answers)
    state = replay(order, [move.at for move in moves])
    completed = run.status is ActivityRunStatus.COMPLETED
    ended = "ended" in (run.outcome or {})
    if ended or not state.finished:
        winner: Side | Literal["draw"] | None = None
    elif state.winner is None:
        winner = "draw"
    else:
        winner = side_of(state.winner, viewer)

    return TttRunOut(
        **base,
        kind="tic_tac_toe",
        mark="x" if viewer == order[0] else "o",
        board=[None if owner is None else side_of(owner, viewer) for owner in state.board],
        moves=turns.move_outs(moves, viewer),
        turn=None if completed or state.mover is None else side_of(state.mover, viewer),
        line=None if state.line is None else list(state.line),
        winner=winner,
    )
