"""A Duo's activities from outside the activity screens: the summary Matches and
the Duo snapshot show, and the saved first-hangout plan.

This module doesn't import the Duo service, so the Duo snapshot can use it.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.schemas import ActivitySummary, GameSummary, LastResult, LastScore
from app.modules.duos.after_dark import AFTER_DARK_KINDS, both_on_many

# A run that wasn't ended (by End game or after two weeks quiet): only these count as
# played, as earlier plays of a kind, or as having used their questions.
NOT_ENDED = or_(ActivityRun.outcome.is_(None), ~ActivityRun.outcome.has_key("ended"))


async def summaries(db: AsyncSession, matches: Sequence[Match]) -> dict[uuid.UUID, ActivitySummary]:
    ids = [match.id for match in matches]
    found = {match_id: ActivitySummary(runs=0, ready_at=None) for match_id in ids}
    if not ids:
        return found
    # A Duo's After dark runs count only while both members have it on.
    shown = await both_on_many(db, ids)
    rows = await db.execute(
        select(
            ActivityRun.match_id,
            func.count(),
            func.max(ActivityRun.ready_at).filter(ActivityRun.status == ActivityRunStatus.READY),
        )
        .where(
            ActivityRun.match_id.in_(ids),
            or_(ActivityRun.kind.not_in(AFTER_DARK_KINDS), ActivityRun.match_id.in_(shown)),
        )
        .group_by(ActivityRun.match_id)
    )
    for match_id, count, ready_at in rows.tuples().all():
        found[match_id] = ActivitySummary(runs=count, ready_at=ready_at)
    return found


async def saved_plan(db: AsyncSession, match_id: uuid.UUID) -> uuid.UUID | None:
    result: uuid.UUID | None = await db.scalar(
        select(ActivityRun.id).where(
            ActivityRun.match_id == match_id, ActivityRun.saved_at.is_not(None)
        )
    )
    return result


def _line(kind: ActivityKind, mine: int, theirs: int) -> str:
    """The score as a short neutral line, the viewer's first."""
    if kind is ActivityKind.STONE_PAPER_SCISSORS:
        return f"{mine}\u2013{theirs}"
    if kind is ActivityKind.EGG_RACE:
        # Times in milliseconds, said in seconds: "38.0 s to 41.3 s".
        return f"{mine / 1000:.1f} s to {theirs / 1000:.1f} s"
    return f"{mine} to {theirs}"


def _last_result(
    kind: ActivityKind, outcome: dict[str, Any] | None, viewer: uuid.UUID, at: datetime
) -> LastResult:
    """The stored outcome as the viewer sees it; no outcome means a date only."""
    if kind is ActivityKind.SWIM_TEAM and outcome and "distance" in outcome:
        # Swum together: no winner, just how far.
        return LastResult(
            winner=None, summary=f"{int(outcome['distance']) // 1000} m together", score=None, at=at
        )
    if not outcome or "winner" not in outcome:
        return LastResult(winner=None, summary=None, score=None, at=at)
    winner = outcome["winner"]
    result: Literal["me", "them", "draw"] = (
        "draw" if winner is None else ("me" if winner == str(viewer) else "them")
    )
    if "score" not in outcome:
        return LastResult(winner=result, summary=None, score=None, at=at)
    score: dict[str, int] = outcome["score"]
    mine = score.get(str(viewer), 0)
    theirs = next((n for who, n in score.items() if who != str(viewer)), 0)
    return LastResult(
        winner=result,
        summary=_line(kind, mine, theirs),
        score=LastScore(mine=mine, theirs=theirs),
        at=at,
    )


async def games(
    db: AsyncSession, match_id: uuid.UUID, viewer: uuid.UUID
) -> dict[ActivityKind, GameSummary]:
    """Per game the Duo has finished (an ended run doesn't count): how many times,
    and the last result as ``viewer`` sees it. One query (and After dark's, only while
    both members have it on)."""
    hidden = AFTER_DARK_KINDS if not await both_on_many(db, [match_id]) else frozenset()
    counted = (
        select(
            ActivityRun.kind,
            ActivityRun.outcome,
            ActivityRun.completed_at,
            ActivityRun.updated_at,
            func.count().over(partition_by=ActivityRun.kind).label("played"),
            func.row_number()
            .over(
                partition_by=ActivityRun.kind,
                order_by=(ActivityRun.completed_at.desc().nulls_last(), ActivityRun.id),
            )
            .label("rank"),
        )
        .where(
            ActivityRun.match_id == match_id,
            ActivityRun.status == ActivityRunStatus.COMPLETED,
            NOT_ENDED,
            ActivityRun.kind.not_in(hidden),
        )
        .subquery()
    )
    rows = await db.execute(select(counted).where(counted.c.rank == 1))
    found: dict[ActivityKind, GameSummary] = {}
    for kind, outcome, completed_at, updated_at, played, _rank in rows.tuples().all():
        last = _last_result(kind, outcome, viewer, completed_at or updated_at)
        found[kind] = GameSummary(played=played, last=last)
    return found
