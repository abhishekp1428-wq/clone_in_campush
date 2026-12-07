"""Ludo for two: red and yellow, from opposite corners, four tokens each (Abhishek's
Campus Games rules). A 6 brings a token out and rolls again; so does taking a token
(it goes back to base) and bringing one home; three 6s in a row lose the turn. The
starting squares and the stars are safe. A token goes home on the exact roll.

The dice are the server's: roll ``k`` comes from a secret seed kept in the run, so no
one can choose or replay a roll, and only the roll in play is ever shown. A roll with
no move passes by itself, and a roll with only one possible move makes it, so a
take-your-time game never waits on a tap that changes nothing. The choices left are
``m1``, ``m2``… (which token takes the roll); either player may ``resign``.

Positions are each side's own: -1 in base, 0-50 along the track from their start,
51-55 up their home column, 56 home.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Final, Literal

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.rules import turns
from app.modules.activities.rules.common import Answers, answer_invalid, not_your_part, side_of
from app.modules.activities.schemas import (
    Answer,
    LudoRunOut,
    LudoStepOut,
    ResignAnswer,
    Side,
    TokenAnswer,
)
from app.modules.duos.lifecycle import partner_of

RESIGN: Final = "resign"
HOME: Final = 56
TRACK_END: Final = 50
# Where each colour joins the shared 52-square track, and the squares nobody is taken on.
START: Final[Mapping[str, int]] = {"red": 0, "yellow": 26}
SAFE: Final = frozenset({0, 8, 13, 21, 26, 34, 39, 47})
COLORS: Final = ("red", "yellow")
# The rolls a view keeps: plenty to show what just happened.
STEPS_SHOWN: Final = 40
# A game is decided long before this; a bound, so no replay can run away.
MAX_ROLLS: Final = 5000


def roll(seed: str, k: int) -> int:
    """Roll ``k`` (from 1): 1-6, evenly, from the run's secret seed."""
    digest = hmac.new(bytes.fromhex(seed), f"roll:{k}".encode(), hashlib.sha256).digest()
    counter = 0
    while True:
        for byte in digest:
            if byte < 252:  # 252 = 42 * 6: the rest would favour low numbers
                return byte % 6 + 1
        counter += 1  # pragma: no cover - 32 bytes all >= 252 is about 1 in 10^68
        digest = hmac.new(
            bytes.fromhex(seed), f"roll:{k}:{counter}".encode(), hashlib.sha256
        ).digest()


def track_square(color: str, pos: int) -> int | None:
    """The shared track square of a position, or None off the track (base, home column)."""
    if not 0 <= pos <= TRACK_END:
        return None
    return (START[color] + pos) % 52


@dataclass(frozen=True, slots=True)
class Step:
    by: uuid.UUID
    dice: int
    token: int | None = None
    from_pos: int | None = None
    to_pos: int | None = None
    captured: int = 0
    auto: bool = False
    passed: Literal["no_move", "three_sixes"] | None = None


@dataclass(slots=True)
class LudoState:
    tokens: dict[uuid.UUID, list[int]]
    steps: list[Step] = field(default_factory=list)
    # The roll waiting for a choice: whose, the dice, the tokens that may take it, and
    # the choice's key.
    mover: uuid.UUID | None = None
    dice: int | None = None
    choices: list[int] = field(default_factory=list)
    key: str | None = None
    winner: uuid.UUID | None = None


def _options(tokens: Sequence[int], dice: int) -> list[int]:
    """The tokens that can take ``dice``, one per starting position (two tokens on the
    same square, or both in base, make the same move)."""
    seen: set[int] = set()
    options: list[int] = []
    for i, pos in enumerate(tokens):
        can = dice == 6 if pos == -1 else pos + dice <= HOME
        if can and pos != HOME and pos not in seen:
            seen.add(pos)
            options.append(i)
    return options


def _legal(tokens: Sequence[int], dice: int, token: int) -> bool:
    pos = tokens[token]
    return pos != HOME and (dice == 6 if pos == -1 else pos + dice <= HOME)


def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    return turns.order_of(run)


def replay(order: tuple[uuid.UUID, uuid.UUID], seed: str, answers: Answers) -> LudoState:
    """The game from its seed and choices: played up to the roll waiting for a choice
    (or the end), then a resignation, if there is one, gives it to the other."""
    state = _played(order, seed, answers)
    if state.winner is None:
        for member in order:
            if (member, RESIGN) in answers:
                state.winner = order[1] if member == order[0] else order[0]
                state.mover, state.dice, state.choices, state.key = None, None, [], None
    return state


def _played(order: tuple[uuid.UUID, uuid.UUID], seed: str, answers: Answers) -> LudoState:
    color_of = dict(zip(order, COLORS, strict=True))
    state = LudoState(tokens={member: [-1, -1, -1, -1] for member in order})
    current = 0
    sixes = 0
    choice_no = 1
    for k in range(1, MAX_ROLLS + 1):
        member = order[current]
        other = order[1 - current]
        mine = state.tokens[member]
        dice = roll(seed, k)
        sixes = sixes + 1 if dice == 6 else 0
        if sixes == 3:
            state.steps.append(Step(by=member, dice=dice, passed="three_sixes"))
            current, sixes = 1 - current, 0
            continue
        options = _options(mine, dice)
        if not options:
            state.steps.append(Step(by=member, dice=dice, passed="no_move"))
            current, sixes = 1 - current, 0
            continue
        auto = len(options) == 1
        if auto:
            token = options[0]
        else:
            key = turns.move_key(choice_no)
            stored = answers.get((member, key))
            if stored is None:
                state.mover, state.dice, state.key = member, dice, key
                state.choices = [i for i in range(4) if _legal(mine, dice, i)]
                return state
            token = int(stored["token"])
            if not _legal(mine, dice, token):  # pragma: no cover - checked as it came in
                raise ValueError("a stored Ludo move isn't legal")
            choice_no += 1
        start = mine[token]
        end = 0 if start == -1 else start + dice
        mine[token] = end
        taken = 0
        square = track_square(color_of[member], end)
        if square is not None and square not in SAFE:
            theirs = state.tokens[other]
            for i, pos in enumerate(theirs):
                if track_square(color_of[other], pos) == square:
                    theirs[i] = -1
                    taken += 1
        state.steps.append(
            Step(
                by=member,
                dice=dice,
                token=token,
                from_pos=start,
                to_pos=end,
                captured=taken,
                auto=auto,
            )
        )
        if all(pos == HOME for pos in mine):
            state.winner = member
            return state
        if not (dice == 6 or taken or end == HOME):
            current, sixes = 1 - current, 0
    raise ValueError("a Ludo game ran past its bound")  # pragma: no cover


def _state(run: ActivityRun, answers: Answers) -> LudoState:
    return replay(order_of(run), str(run.content["seed"]), answers)


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    """Red goes first: the starter in a Duo's first game, then the other way each game.
    The seed stays on the server: no view ever includes it."""
    first = uuid.UUID(str(earlier[-1]["order"][1])) if earlier else viewer
    return {"order": [str(first), str(partner_of(match, first))], "seed": secrets.token_hex(16)}


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
) -> dict[str, Any]:
    if viewer not in order_of(run):
        raise not_your_part()
    stored = answers.get((viewer, round_key))
    if round_key == RESIGN:
        if not isinstance(answer, ResignAnswer):
            raise answer_invalid("answer", "wrong_type")
        if stored is not None:
            return dict(stored)
        if _state(run, answers).winner is not None:
            raise answer_invalid("roundKey", "finished")
        return {"resigned": True}
    if not isinstance(answer, TokenAnswer):
        raise answer_invalid("answer", "wrong_type")
    if stored is not None:  # a retried command: compared with what was stored
        return {"token": answer.token}
    state = _state(run, answers)
    if state.winner is not None or state.mover != viewer:
        raise not_your_part()
    if round_key != state.key:
        raise answer_invalid("roundKey", "unknown")
    if answer.token not in state.choices:
        raise answer_invalid("token", "cannot_move")
    return {"token": answer.token}


def finished(run: ActivityRun, answers: Answers) -> bool:
    return _state(run, answers).winner is not None


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    state = _state(run, answers)
    return None if state.winner is not None else state.mover


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    state = _state(run, answers)
    return {
        "winner": None if state.winner is None else str(state.winner),
        "score": {
            str(member): sum(1 for pos in tokens if pos == HOME)
            for member, tokens in state.tokens.items()
        },
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> LudoRunOut:
    order = order_of(run)
    state = _state(run, answers)
    ended = "ended" in (run.outcome or {})
    playing = run.status is not ActivityRunStatus.COMPLETED and state.winner is None
    winner: Side | Literal["draw"] | None = None
    if not ended and state.winner is not None:
        winner = side_of(state.winner, viewer)
    return LudoRunOut(
        **base,
        kind="ludo",
        color="red" if viewer == order[0] else "yellow",
        mine=list(state.tokens[viewer]),
        theirs=list(state.tokens[partner]),
        turn=side_of(state.mover, viewer) if playing and state.mover is not None else None,
        dice=state.dice if playing else None,
        choices=state.choices if playing and state.mover == viewer else [],
        key=state.key if playing and state.mover == viewer else None,
        steps=[
            LudoStepOut(
                by=side_of(step.by, viewer),
                dice=step.dice,
                token=step.token,
                from_pos=step.from_pos,
                to_pos=step.to_pos,
                captured=step.captured,
                auto=step.auto,
                passed=step.passed,
            )
            for step in state.steps[-STEPS_SHOWN:]
        ],
        winner=winner,
    )
