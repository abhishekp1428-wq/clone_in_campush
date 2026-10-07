"""Keeping a Duo's shared moments: one per (Duo, source), whoever gets there first.

Activities (a finished run), the Music Room (both reacted to a song) and the
Movie Room (both reacted to "that scene") keep their moments here, in the same
transaction as what made them. This module imports no feature module, so all
of them can use it. Phase 16 adds the timeline.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import MomentKind
from app.db.models import DuoMoment


async def keep(
    db: AsyncSession,
    match_id: uuid.UUID,
    kind: MomentKind,
    source_key: str,
    *,
    run_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> DuoMoment:
    """The moment for ``source_key``: kept now, or the one already kept."""
    await db.execute(
        insert(DuoMoment)
        .values(
            id=uuid.uuid4(),
            match_id=match_id,
            kind=kind,
            source_key=source_key,
            run_id=run_id,
            created_at=now or datetime.now(UTC),
        )
        .on_conflict_do_nothing(index_elements=[DuoMoment.match_id, DuoMoment.source_key])
    )
    moment = await kept(db, match_id, source_key)
    assert moment is not None
    return moment


async def kept(db: AsyncSession, match_id: uuid.UUID, source_key: str) -> DuoMoment | None:
    result: DuoMoment | None = await db.scalar(
        select(DuoMoment).where(DuoMoment.match_id == match_id, DuoMoment.source_key == source_key)
    )
    return result
