"""Egg Race (After dark): the same maze for both, each played alone, any time.

The server makes a 12 x 16 maze (recursive backtracker) from a seed drawn with
``secrets`` when the run starts, and stores both: the app draws the walls from
the view and never makes a maze of its own, so no randomness has to agree across
languages. Each member's answer (round ``run``) is their moves and time; the
server replays the moves on the stored walls and refuses a path through a wall,
one that stops short of the egg, and a time under 25 ms a move. Times are the
phone's (the spec trusts them after that check). The other's result stays sealed
until both have finished; then the faster time wins, and equal times draw.

Walls: one hex digit per cell, row by row; 1 = up, 2 = right, 4 = down, 8 = left.
"""

from __future__ import annotations

import random
import uuid
from typing import Any, Final, Literal

from app.db.models import ActivityRun, Match
from app.modules.activities.rules.common import (
    Answers,
    answer_invalid,
    not_your_part,
    side_of,
)
from app.modules.activities.schemas import Answer, RaceAnswer, RaceResultOut, RaceRunOut, Side

COLS: Final = 12
ROWS: Final = 16
START: Final = (0, 0)
EGG: Final = (COLS - 1, ROWS - 1)
MIN_MS_PER_MOVE: Final = 25
MAX_MOVES: Final = 768
ROUND: Final = "run"

UP, RIGHT, DOWN, LEFT = 1, 2, 4, 8
_STEPS: Final = {"U": (0, -1, UP), "R": (1, 0, RIGHT), "D": (0, 1, DOWN), "L": (-1, 0, LEFT)}
_OPPOSITE: Final = {UP: DOWN, RIGHT: LEFT, DOWN: UP, LEFT: RIGHT}


def generate(seed: int) -> str:
    """The maze for ``seed``: every cell reachable, the outer walls closed. Iterative,
    so a large maze can't run out of stack. ``random.Random`` here only turns the
    stored seed into the same maze every time; the seed itself comes from ``secrets``."""
    pick = random.Random(seed)  # noqa: S311 - deterministic expansion of a secrets seed
    walls = [UP | RIGHT | DOWN | LEFT] * (COLS * ROWS)
    seen = [False] * (COLS * ROWS)
    stack = [0]
    seen[0] = True
    while stack:
        at = stack[-1]
        x, y = at % COLS, at // COLS
        options = [
            (nx, ny, wall)
            for dx, dy, wall in _STEPS.values()
            if 0 <= (nx := x + dx) < COLS
            and 0 <= (ny := y + dy) < ROWS
            and not seen[ny * COLS + nx]
        ]
        if not options:
            stack.pop()
            continue
        nx, ny, wall = options[pick.randrange(len(options))]
        nxt = ny * COLS + nx
        walls[at] &= ~wall
        walls[nxt] &= ~_OPPOSITE[wall]
        seen[nxt] = True
        stack.append(nxt)
    return "".join(f"{cell:x}" for cell in walls)


def replay(walls: str, moves: str) -> tuple[int, int] | None:
    """Where ``moves`` end on ``walls``, or None if one goes through a wall."""
    x, y = START
    for move in moves:
        dx, dy, wall = _STEPS[move]
        if int(walls[y * COLS + x], 16) & wall:
            return None
        x, y = x + dx, y + dy
    return x, y


def new_content(match: Match, seed: int) -> dict[str, Any]:
    return {
        "members": [str(match.user_low_id), str(match.user_high_id)],
        "seed": seed,
        "walls": generate(seed),
    }


def _members(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    low, high = run.content["members"]
    return uuid.UUID(str(low)), uuid.UUID(str(high))


def clean(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers
) -> dict[str, Any]:
    if viewer not in _members(run):
        raise not_your_part()
    if round_key != ROUND:
        raise answer_invalid("roundKey", "unknown")
    if not isinstance(answer, RaceAnswer):
        raise answer_invalid("answer", "wrong_type")
    cleaned = {"moves": answer.moves, "timeMs": answer.time_ms}
    stored = answers.get((viewer, ROUND))
    if stored is not None:
        # A retry of the same command must be the same answer.
        if stored == cleaned:
            return stored
        raise answer_invalid("answer")
    end = replay(str(run.content["walls"]), answer.moves)
    if end is None:
        raise answer_invalid("moves", "through_wall")
    if end != EGG:
        raise answer_invalid("moves", "doesnt_reach")
    if answer.time_ms < MIN_MS_PER_MOVE * len(answer.moves):
        raise answer_invalid("timeMs", "too_fast")
    return cleaned


def finished(run: ActivityRun, answers: Answers) -> bool:
    return all((member, ROUND) in answers for member in _members(run))


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    low, high = _members(run)
    times = {member: int(answers[(member, ROUND)]["timeMs"]) for member in (low, high)}
    winner = None if times[low] == times[high] else min(times, key=lambda member: times[member])
    return {
        "winner": None if winner is None else str(winner),
        "score": {str(member): ms for member, ms in times.items()},
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> RaceRunOut:
    mine = answers.get((viewer, ROUND))
    theirs = answers.get((partner, ROUND))
    both = mine is not None and theirs is not None
    winner: Side | Literal["draw"] | None = None
    if mine is not None and theirs is not None:
        a, b = int(mine["timeMs"]), int(theirs["timeMs"])
        winner = "draw" if a == b else side_of(viewer if a < b else partner, viewer)
    return RaceRunOut(
        **base,
        kind="egg_race",
        cols=COLS,
        rows=ROWS,
        walls=str(run.content["walls"]),
        start=START,
        egg=EGG,
        mine=RaceResultOut(moves=mine["moves"], time_ms=mine["timeMs"]) if mine else None,
        theirs=(
            RaceResultOut(moves=theirs["moves"], time_ms=theirs["timeMs"])
            if both and theirs
            else None
        ),
        partner_finished=theirs is not None,
        winner=winner,
    )
