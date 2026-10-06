"""A Duo's activities from outside the activity screens: the summary Matches and
the Duo snapshot show, and the saved first-hangout plan.

This module doesn't import the Duo service, so the Duo snapshot can use it.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.schemas import ActivitySummary


async def summaries(db: AsyncSession, matches: Sequence[Match]) -> dict[uuid.UUID, ActivitySummary]:
    ids = [match.id for match in matches]
    found = {match_id: ActivitySummary(runs=0, ready_at=None) for match_id in ids}
    if not ids:
        return found
    rows = await db.execute(
        select(
            ActivityRun.match_id,
            func.count(),
            func.max(ActivityRun.ready_at).filter(ActivityRun.status == ActivityRunStatus.READY),
        )
        .where(ActivityRun.match_id.in_(ids))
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
