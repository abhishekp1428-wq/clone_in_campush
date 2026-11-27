"""Keeping and reading a Duo's shared moments: one per (Duo, source).

Activities (a finished run), the Music Room (both reacted to a song) and the
Movie Room (both reacted to "that scene") keep their moments here, in the same
transaction as what made them. This module imports no feature module, so all
of them can use it.

Phase 16 adds the timeline. Until it existed a moment could be written and then
never read: the runs come back with the Duo and the rooms carry the reaction for
whatever is playing now, so a song loved three weeks ago had a row nobody could
reach. `timeline` reads them back in their own right, newest first.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import MomentKind
from app.db.models import DuoMoment

# The wall shows a Duo's whole history, so it pages rather than returning
# everything a long-running Duo has collected.
PAGE_DEFAULT = 30
PAGE_MAX = 100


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


@dataclass(frozen=True)
class Timeline:
    """One page of a Duo's history, newest first."""

    items: list[DuoMoment]
    has_more: bool


async def timeline(
    db: AsyncSession,
    match_id: uuid.UUID,
    *,
    before: datetime | None = None,
    before_id: uuid.UUID | None = None,
    limit: int = PAGE_DEFAULT,
    hidden_kinds: frozenset[MomentKind] = frozenset(),
) -> Timeline:
    """The Duo's moments, newest first, a page at a time.

    The order is ``(created_at, id)``, and the cursor is that whole pair: two
    activities can finish inside the same microsecond, and comparing on the
    timestamp alone would then drop whichever of them fell on the far side of a
    page boundary. ``before_id`` is optional so an older client sending only
    ``before`` still pages correctly, just without that tie-break.
    """
    query = select(DuoMoment).where(DuoMoment.match_id == match_id)
    # The caller's (After dark's moments, while either member has it off).
    if hidden_kinds:
        query = query.where(DuoMoment.kind.not_in(hidden_kinds))
    if before is not None:
        if before_id is not None:
            query = query.where(tuple_(DuoMoment.created_at, DuoMoment.id) < (before, before_id))
        else:
            query = query.where(DuoMoment.created_at < before)
    rows = list(
        (
            await db.scalars(
                query.order_by(DuoMoment.created_at.desc(), DuoMoment.id.desc()).limit(limit + 1)
            )
        ).all()
    )
    return Timeline(items=rows[:limit], has_more=len(rows) > limit)
