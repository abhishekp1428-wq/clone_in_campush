"""Server-authoritative Dots & Boxes rules and viewer-relative replay."""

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
from app.modules.activities.schemas import Answer, BoxesOut, DotsMoveOut, DotsRunOut, Side
from app.modules.duos.lifecycle import partner_of

BOX_ROWS: Final = 4
BOX_COLUMNS: Final = 4
# Horizontal lines come first (row by row), then vertical ones.
HORIZONTAL_LINES: Final = (BOX_ROWS + 1) * BOX_COLUMNS
VERTICAL_LINES: Final = BOX_ROWS * (BOX_COLUMNS + 1)
LINES: Final = HORIZONTAL_LINES + VERTICAL_LINES
BOXES: Final = BOX_ROWS * BOX_COLUMNS


@dataclass(frozen=True, slots=True)
class DotsState:
    lines: list[uuid.UUID | None]
    boxes: list[uuid.UUID | None]
    closed: list[list[int]]
    finished: bool
    mover: uuid.UUID | None


def box_lines(box: int) -> tuple[int, int, int, int]:
    row, column = divmod(box, BOX_COLUMNS)
    top = row * BOX_COLUMNS + column
    bottom = top + BOX_COLUMNS
    left = HORIZONTAL_LINES + row * (BOX_COLUMNS + 1) + column
    right = left + 1
    return top, bottom, left, right


def boxes_of(line: int) -> tuple[int, ...]:
    adjacent: list[int] = []
    if line < HORIZONTAL_LINES:
        row, column = divmod(line, BOX_COLUMNS)
        if row > 0:
            adjacent.append((row - 1) * BOX_COLUMNS + column)
        if row < BOX_ROWS:
            adjacent.append(row * BOX_COLUMNS + column)
    else:
        row, column = divmod(line - HORIZONTAL_LINES, BOX_COLUMNS + 1)
        if column > 0:
            adjacent.append(row * BOX_COLUMNS + column - 1)
        if column < BOX_COLUMNS:
            adjacent.append(row * BOX_COLUMNS + column)
    return tuple(sorted(adjacent))


def replay(order: tuple[uuid.UUID, uuid.UUID], lines: Sequence[int]) -> DotsState:
    drawn: list[uuid.UUID | None] = [None] * LINES
    boxes: list[uuid.UUID | None] = [None] * BOXES
    closed: list[list[int]] = []
    current = order[0]

    for at in lines:
        drawn[at] = current
        newly_closed: list[int] = []
        for box in boxes_of(at):
            if boxes[box] is None and all(drawn[line] is not None for line in box_lines(box)):
                boxes[box] = current
                newly_closed.append(box)
        closed.append(newly_closed)

        if all(owner is not None for owner in boxes):
            return DotsState(drawn, boxes, closed, True, None)
        if not newly_closed:
            current = order[1] if current == order[0] else order[0]

    return DotsState(drawn, boxes, closed, False, current)


def _state(run: ActivityRun, answers: Answers) -> DotsState:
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
        return "taken" if state.lines[at] is not None else None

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
    first, second = turns.order_of(run)
    scores = {
        first: state.boxes.count(first),
        second: state.boxes.count(second),
    }
    winner: uuid.UUID | None = None
    if scores[first] > scores[second]:
        winner = first
    elif scores[second] > scores[first]:
        winner = second
    return {
        "winner": None if winner is None else str(winner),
        "score": {str(user_id): score for user_id, score in scores.items()},
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> DotsRunOut:
    order = turns.order_of(run)
    moves = turns.moves_of(run, answers)
    state = replay(order, [move.at for move in moves])
    completed = run.status is ActivityRunStatus.COMPLETED
    ended = "ended" in (run.outcome or {})

    if ended or not completed or not state.finished:
        winner: Side | Literal["draw"] | None = None
    else:
        mine = state.boxes.count(viewer)
        theirs = state.boxes.count(partner)
        winner = "draw" if mine == theirs else "me" if mine > theirs else "them"

    return DotsRunOut(
        **base,
        kind="dots_and_boxes",
        lines=[None if owner is None else side_of(owner, viewer) for owner in state.lines],
        boxes=[None if owner is None else side_of(owner, viewer) for owner in state.boxes],
        moves=[
            DotsMoveOut(
                by=side_of(move.by, viewer),
                at=move.at,
                made_at=move.made_at,
                closed=state.closed[index],
            )
            for index, move in enumerate(moves)
        ],
        turn=None if completed or state.mover is None else side_of(state.mover, viewer),
        score=BoxesOut(mine=state.boxes.count(viewer), theirs=state.boxes.count(partner)),
        winner=winner,
    )
