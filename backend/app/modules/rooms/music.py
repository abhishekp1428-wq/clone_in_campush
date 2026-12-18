"""The Duo's music queue and track reactions, below the endpoints.

The queue holds each catalogue track once, in order. A new Duo's queue starts
with the catalogue's starter songs (added by nobody). Adding takes the Duo's row
lock, so positions never collide; Song Swap's reveal adds through here too.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import DuoQueueItem, Match
from app.infra.outbox import emit
from app.modules.rooms.catalogue import CATALOGUE
from app.modules.rooms.engine_client import EngineTrack

QUEUE_ADDED = "queue.added"


async def lock_duo(db: AsyncSession, match_id: uuid.UUID) -> None:
    """The Duo's row lock: queue positions are given out one at a time."""
    await db.execute(select(Match.id).where(Match.id == match_id).with_for_update())


async def ensure_queue(db: AsyncSession, match_id: uuid.UUID) -> None:
    """A Duo's first look at its queue finds the starter songs (once, even if two look)."""
    if await db.scalar(select(exists().where(DuoQueueItem.match_id == match_id))):
        return
    for position, track_id in enumerate(CATALOGUE.starter_queue, start=1):
        await db.execute(
            insert(DuoQueueItem)
            .values(
                id=uuid.uuid4(),
                match_id=match_id,
                track_id=track_id,
                source="sample",
                source_track_id=track_id,
                position=position,
            )
            .on_conflict_do_nothing()
        )


async def queue(db: AsyncSession, match_id: uuid.UUID) -> list[DuoQueueItem]:
    return list(
        (
            await db.scalars(
                select(DuoQueueItem)
                .where(DuoQueueItem.match_id == match_id)
                .order_by(DuoQueueItem.position)
            )
        ).all()
    )


async def add_tracks(
    db: AsyncSession,
    match_id: uuid.UUID,
    additions: Sequence[tuple[str, uuid.UUID | None]],
) -> list[DuoQueueItem]:
    """Adds (track, added by) pairs not queued yet, in order; returns the new items.
    Takes the Duo's lock; the caller commits."""
    await lock_duo(db, match_id)
    await ensure_queue(db, match_id)
    queued = {(item.source, item.source_track_id): item for item in await queue(db, match_id)}
    last = await db.scalar(
        select(func.coalesce(func.max(DuoQueueItem.position), 0)).where(
            DuoQueueItem.match_id == match_id
        )
    )
    position = int(last or 0)
    added: list[DuoQueueItem] = []
    for track_id, added_by in additions:
        identity = ("sample", track_id)
        if identity in queued or track_id not in CATALOGUE.tracks:
            continue
        position += 1
        item = DuoQueueItem(
            id=uuid.uuid4(),
            match_id=match_id,
            track_id=track_id,
            source="sample",
            source_track_id=track_id,
            added_by_id=added_by,
            position=position,
        )
        db.add(item)
        queued[identity] = item
        added.append(item)
    if added:
        await db.flush()
        emit(
            db,
            QUEUE_ADDED,
            {"duoId": str(match_id), "itemIds": [str(item.id) for item in added]},
        )
    return added


async def add_engine_track(
    db: AsyncSession,
    match_id: uuid.UUID,
    added_by: uuid.UUID,
    track: EngineTrack,
) -> tuple[DuoQueueItem, bool]:
    """Add one server-resolved iTunes track; metadata never comes from the client."""
    await lock_duo(db, match_id)
    await ensure_queue(db, match_id)
    existing = await db.scalar(
        select(DuoQueueItem).where(
            DuoQueueItem.match_id == match_id,
            DuoQueueItem.source == "itunes",
            DuoQueueItem.source_track_id == track.id,
        )
    )
    if existing is not None:
        return existing, False
    last = await db.scalar(
        select(func.coalesce(func.max(DuoQueueItem.position), 0)).where(
            DuoQueueItem.match_id == match_id
        )
    )
    item = DuoQueueItem(
        id=uuid.uuid4(),
        match_id=match_id,
        track_id=f"itunes:{track.id}",
        source="itunes",
        source_track_id=track.id,
        added_by_id=added_by,
        position=int(last or 0) + 1,
        title=track.title,
        artist=track.artist,
        duration_ms=min(track.duration_ms, 30_000),
        artwork_url=track.artwork_url,
        link=track.link,
    )
    db.add(item)
    await db.flush()
    emit(db, QUEUE_ADDED, {"duoId": str(match_id), "itemIds": [str(item.id)]})
    return item, True
