"""Swim Team (After dark, live only): one swimmer, two players, the starter steering
left and the other right (spec, Swim Team).

The swim itself happens on the two phones, in lockstep over the realtime
connection (``app.modules.realtime.swim``); the server stores only the seed the
lanes come from (drawn with ``secrets`` as the run starts, so a rematch is a new
seed) and the result. Each phone submits ``result``: the distance it simulated,
in millimetres, and the ticks it took. The run completes when both are in (the
smaller distance is kept; a difference is logged by run id only) or as soon as one
phone submits after the other dropped. Nothing faster than the swimmer can go is
accepted. There's no winner: the two of you swim together.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Final

from app.core.logging import get_logger
from app.db.models import ActivityRun, Match
from app.modules.activities.rules.common import Answers, answer_invalid, not_your_part
from app.modules.activities.schemas import Answer, SwimResultAnswer, SwimRunOut

log = get_logger(__name__)

ROUND: Final = "result"
TICKS_PER_SECOND: Final = 30
# The swimmer's top speed (a burst), in millimetres a tick. The app's simulation
# (frontend/src/lib/games/swim.ts) uses the same number; a test holds them equal.
MAX_SPEED_PER_TICK: Final = 100


def new_content(match: Match, viewer: uuid.UUID, seed: int) -> dict[str, Any]:
    """The two players, the starter first (they steer left), and the lanes' seed."""
    other = match.user_high_id if viewer == match.user_low_id else match.user_low_id
    return {"members": [str(viewer), str(other)], "seed": seed}


def members_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    left, right = run.content["members"]
    return uuid.UUID(str(left)), uuid.UUID(str(right))


# A phone's clock and the server's disagree a little; a swim can't be longer than this
# much past the time since its run began.
CLOCK_SLACK_SECONDS: Final = 5


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    if viewer not in members_of(run):
        raise not_your_part()
    if round_key != ROUND:
        raise answer_invalid("roundKey", "unknown")
    if not isinstance(answer, SwimResultAnswer):
        raise answer_invalid("answer", "wrong_type")
    cleaned = {"distance": answer.distance, "ticks": answer.ticks, "dropped": answer.dropped}
    stored = answers.get((viewer, ROUND))
    if stored is not None:
        if stored == cleaned:
            return stored
        raise answer_invalid("answer")
    # No longer than the time since the run began: a result posted at once is no swim.
    elapsed = (now - run.created_at).total_seconds() + CLOCK_SLACK_SECONDS
    if answer.ticks > max(0, elapsed) * TICKS_PER_SECOND:
        raise answer_invalid("ticks", "too_many")
    if answer.distance > answer.ticks * MAX_SPEED_PER_TICK:
        raise answer_invalid("distance", "too_far")
    return cleaned


def finished(run: ActivityRun, answers: Answers) -> bool:
    results = [answers.get((member, ROUND)) for member in members_of(run)]
    in_ = [result for result in results if result is not None]
    return len(in_) == 2 or any(result.get("dropped") for result in in_)


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    distances = [
        int(result["distance"])
        for member in members_of(run)
        if (result := answers.get((member, ROUND))) is not None
    ]
    if len(set(distances)) > 1:
        log.info("swim_results_differ", run_id=str(run.id))
    return {"distance": min(distances)}


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> SwimRunOut:
    left, _right = members_of(run)
    settled = (run.outcome or {}).get("distance")
    return SwimRunOut(
        **base,
        kind="swim_team",
        role="left" if viewer == left else "right",
        seed=int(run.content["seed"]),
        submitted=(viewer, ROUND) in answers,
        distance=None if settled is None else int(settled),
    )
