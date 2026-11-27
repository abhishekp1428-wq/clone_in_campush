"""Server-authoritative Drop Four rules and viewer-relative replay."""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal, TypeVar

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.rules import turns
from app.modules.activities.rules.common import Answers, side_of
from app.modules.activities.schemas import Answer, DiscOut, DropFourRunOut, Side
from app.modules.duos.lifecycle import partner_of

COLUMNS: Final = 7
ROWS: Final = 6
WIN_LENGTH: Final = 4
T = TypeVar("T")


@dataclass(frozen=True, slots=True)
class FourState:
    columns: list[list[uuid.UUID]]
    line: list[tuple[int, int]] | None
    winner: uuid.UUID | None
    finished: bool
    mover: uuid.UUID | None


def winning_line(columns: Sequence[Sequence[T]], column: int) -> list[tuple[int, int]] | None:
    """Return the whole winning run through the top disc in column, if any."""
    if not 0 <= column < COLUMNS or not columns[column]:
        return None

    row = len(columns[column]) - 1
    disc = columns[column][row]
    directions = ((1, 0), (0, 1), (1, 1), (1, -1))

    for delta_column, delta_row in directions:
        run = [(column, row)]
        for sign in (-1, 1):
            next_column = column + sign * delta_column
            next_row = row + sign * delta_row
            while (
                0 <= next_column < COLUMNS
                and 0 <= next_row < ROWS
                and next_row < len(columns[next_column])
                and columns[next_column][next_row] == disc
            ):
                run.append((next_column, next_row))
                next_column += sign * delta_column
                next_row += sign * delta_row
        if len(run) >= WIN_LENGTH:
            return sorted(run)
    return None


def settle(
    columns: Sequence[Sequence[T]], column: int
) -> tuple[list[tuple[int, int]] | None, bool]:
    """Settle the last drop, checking a line before a full-board draw."""
    line = winning_line(columns, column)
    full = sum(len(stack) for stack in columns) >= COLUMNS * ROWS
    return line, line is not None or full


def replay(order: tuple[uuid.UUID, uuid.UUID], played: Sequence[int]) -> FourState:
    columns: list[list[uuid.UUID]] = [[] for _ in range(COLUMNS)]
    current = order[0]
    line: list[tuple[int, int]] | None = None
    winner: uuid.UUID | None = None

    for at in played:
        columns[at].append(current)
        line, is_finished = settle(columns, at)
        if line is not None:
            winner = current
        if is_finished:
            return FourState(columns, line, winner, True, None)
        current = order[1] if current == order[0] else order[0]

    return FourState(columns, line, winner, False, current)


def _state(run: ActivityRun, answers: Answers) -> FourState:
    moves = turns.moves_of(run, answers)
    return replay(turns.order_of(run), [move.at for move in moves])


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    other = partner_of(match, viewer)
    return {"order": [str(viewer), str(other)]}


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
        if at >= COLUMNS:
            return "out_of_range"
        if len(state.columns[at]) >= ROWS:
            return "full"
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
        "line": None if state.line is None else [list(point) for point in state.line],
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> DropFourRunOut:
    moves = turns.moves_of(run, answers)
    state = replay(turns.order_of(run), [move.at for move in moves])
    completed = run.status is ActivityRunStatus.COMPLETED
    ended = "ended" in (run.outcome or {})

    winner: Side | Literal["draw"] | None
    if ended or not completed or not state.finished:
        winner = None
    elif state.winner is None:
        winner = "draw"
    else:
        winner = side_of(state.winner, viewer)

    return DropFourRunOut(
        **base,
        kind="drop_four",
        columns=[[side_of(owner, viewer) for owner in column] for column in state.columns],
        moves=turns.move_outs(moves, viewer),
        turn=None if completed or state.mover is None else side_of(state.mover, viewer),
        line=None
        if state.line is None
        else [DiscOut(column=column, row=row) for column, row in state.line],
        winner=winner,
    )
