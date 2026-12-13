"""The transactional outbox.

A module that changes something other parts of the system must hear about
(a match was made, a Duo ended, an account was suspended) calls ``emit`` in the
same transaction. The event is a row in ``outbox_events``, so it exists exactly
when the change does: a rollback leaves nothing to deliver, and a commit can't
lose it.

``OutboxDispatcher`` delivers events to the handlers registered for their
topic, like the photo worker:

- events are claimed with ``FOR UPDATE SKIP LOCKED``, so several dispatchers
  (API tasks, the worker) never take the same event;
- each event's lock is renewed as its delivery starts, so ``STALE_AFTER``
  measures one event, not the whole batch it was claimed with: a slow batch
  can't make its tail look abandoned to another dispatcher;
- a handler that fails is retried with backoff; after ``MAX_ATTEMPTS`` the
  event is marked failed and kept for an operator;
- if the database goes away mid-batch, the events not yet settled are handed
  back as soon as it returns, rather than sitting locked for ``STALE_AFTER``;
- a dispatcher that dies mid-event leaves it locked; after ``STALE_AFTER``
  another takes it over.

Delivery is **at least once**: an event can reach a handler twice (a crash
after the handler but before the event is marked). Handlers must be idempotent,
keyed by the event's id. An event whose topic has no handler yet is simply
marked dispatched. Dispatched events are purged after ``KEEP_DISPATCHED``, by
the dispatcher itself, once every ``SWEEP_EVERY_SECONDS``.

A commit that emitted events wakes this process's dispatchers at once; other
processes find them on their next poll (``POLL_SECONDS``).
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, event, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.core.logging import get_logger
from app.db.database import Database
from app.db.models import OutboxEvent

log = get_logger(__name__)

MAX_ATTEMPTS = 6
BACKOFF_SECONDS = (1, 5, 30, 120, 600)
# Long enough for the slowest handler. A handler that talks to something slow gives
# up on it sooner than this (the receipt email: `receipts.SEND_WITHIN_SECONDS`), or
# a takeover would repeat what the first dispatcher is still doing.
STALE_AFTER = timedelta(seconds=60)
KEEP_DISPATCHED = timedelta(days=7)
POLL_SECONDS = 1.0
BATCH = 20
SWEEP_EVERY_SECONDS = 3600.0
# Rows deleted per statement when purging, so a large backlog never holds one
# long lock on the table the API writes to with every message.
PURGE_CHUNK = 5000
_EMITTED = "outbox_emitted"


@dataclass(frozen=True)
class OutboxMessage:
    """What a handler receives. ``id`` is the idempotency key for its effects."""

    id: uuid.UUID
    topic: str
    payload: dict[str, Any]
    created_at: datetime
    attempt: int


Handler = Callable[[OutboxMessage], Awaitable[None]]


def emit(db: AsyncSession, topic: str, payload: dict[str, Any]) -> None:
    """Adds an event to the current transaction. ``payload`` is JSON: ids and states,
    never private content (no message text, answers, red flags or reasons given)."""
    db.add(OutboxEvent(topic=topic, payload=payload, attempts=0))
    db.sync_session.info[_EMITTED] = True


# Dispatchers running in this process, woken when a commit carried events.
_local_dispatchers: set[OutboxDispatcher] = set()


@event.listens_for(Session, "after_commit")
def _wake_after_commit(session: Session) -> None:
    if session.info.pop(_EMITTED, False):
        for dispatcher in list(_local_dispatchers):
            dispatcher.notify()


@event.listens_for(Session, "after_rollback")
def _forget_after_rollback(session: Session) -> None:
    session.info.pop(_EMITTED, None)


@dataclass(frozen=True)
class _Claimed:
    id: uuid.UUID
    topic: str
    payload: dict[str, Any]
    created_at: datetime
    attempts: int
    locked_at: datetime


class OutboxDispatcher:
    def __init__(self, database: Database) -> None:
        self.database = database
        self._handlers: dict[str, list[Handler]] = {}
        self._wake = asyncio.Event()
        self._stop = asyncio.Event()
        # Claimed and not settled when the database went away: handed back first.
        self._held: list[_Claimed] = []

    def register(self, topic: str, handler: Handler) -> None:
        self._handlers.setdefault(topic, []).append(handler)

    def notify(self) -> None:
        self._wake.set()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()

    async def run(self) -> None:
        _local_dispatchers.add(self)
        log.info("outbox_dispatcher_started", topics=sorted(self._handlers))
        last_sweep = float("-inf")
        try:
            while not self._stop.is_set():
                worked = False
                # Cleared before looking, not after: a commit that lands while
                # this batch (or the purge) runs sets it again, and the wait
                # below then returns at once instead of sleeping on its event.
                self._wake.clear()
                try:
                    worked = await self.dispatch_batch() > 0
                    if time.monotonic() - last_sweep >= SWEEP_EVERY_SECONDS:
                        last_sweep = time.monotonic()
                        purged = await self.purge()
                        if purged:
                            log.info("outbox_purged", events=purged)
                except OSError as exc:
                    # The exception itself: the log policy writes its type (core.logging).
                    log.warning("outbox_dispatcher_waiting_db", error=exc)
                    await asyncio.sleep(5.0)
                except Exception:
                    log.exception("outbox_dispatcher_error")
                if not worked and not self._stop.is_set():
                    with suppress(TimeoutError):
                        await asyncio.wait_for(self._wake.wait(), timeout=POLL_SECONDS)
        finally:
            _local_dispatchers.discard(self)
            log.info("outbox_dispatcher_stopped")

    async def drain(self) -> int:
        """Delivers every event that is due now (tests and one-off runs)."""
        total = 0
        while count := await self.dispatch_batch():
            total += count
        return total

    # --- one batch ---------------------------------------------------------------------------

    async def _claim(self) -> list[_Claimed]:
        async with self.database.session() as db:
            # The database's clock, not this machine's. It's what stamps
            # `available_at`, and two clocks always disagree: judged by this
            # machine's, a database running ahead makes a new event look not due
            # yet, so the wake on commit finds nothing and the event sits until
            # the next poll. Everything that decides "due" uses this one clock.
            now: datetime = (await db.execute(select(func.now()))).scalar_one()
            due = (
                select(OutboxEvent.id)
                .where(
                    OutboxEvent.dispatched_at.is_(None),
                    OutboxEvent.failed_at.is_(None),
                    OutboxEvent.available_at <= now,
                    (OutboxEvent.locked_at.is_(None)) | (OutboxEvent.locked_at < now - STALE_AFTER),
                )
                .order_by(OutboxEvent.available_at, OutboxEvent.created_at)
                .limit(BATCH)
                .with_for_update(skip_locked=True)
            )
            ids = list((await db.scalars(due)).all())
            if not ids:
                return []
            rows = (
                await db.execute(
                    update(OutboxEvent)
                    .where(OutboxEvent.id.in_(ids))
                    .values(locked_at=now, attempts=OutboxEvent.attempts + 1)
                    .returning(
                        OutboxEvent.id,
                        OutboxEvent.topic,
                        OutboxEvent.payload,
                        OutboxEvent.created_at,
                        OutboxEvent.attempts,
                    )
                )
            ).all()
            await db.commit()
        return [
            _Claimed(row[0], row[1], row[2], row[3], row[4], now)
            for row in sorted(rows, key=lambda row: (row[3], row[0]))
        ]

    async def dispatch_batch(self) -> int:
        """Claims and delivers the next due events. Returns how many were claimed."""
        await self._release_held()
        claimed = await self._claim()
        for index, item in enumerate(claimed):
            current = item
            try:
                renewed = await self._renew(item)
                if renewed is None:
                    continue  # taken over by another dispatcher meanwhile
                current = renewed
                await self._deliver(renewed)
            except Exception:
                # The database went away mid-batch: this event and the rest are
                # unsettled. Hand them back now if it answers, or as soon as it
                # does, rather than leaving them locked for STALE_AFTER. This
                # one is held as last locked (renewed), or the release misses it.
                self._held.extend([current, *claimed[index + 1 :]])
                with suppress(Exception):
                    await self._release_held()
                raise
        return len(claimed)

    async def _release_held(self) -> None:
        """Unlocks events claimed but never settled, without spending an attempt."""
        if not self._held:
            return
        async with self.database.session() as db:
            for item in self._held:
                await db.execute(
                    update(OutboxEvent)
                    .where(OutboxEvent.id == item.id, OutboxEvent.locked_at == item.locked_at)
                    .values(locked_at=None, attempts=func.greatest(OutboxEvent.attempts - 1, 0))
                )
            await db.commit()
        log.info("outbox_events_released", events=len(self._held))
        self._held = []

    async def _renew(self, item: _Claimed) -> _Claimed | None:
        """Renews the event's lock as its delivery starts; None if another
        dispatcher took it over meanwhile (it waited past STALE_AFTER)."""
        async with self.database.session() as db:
            renewed = await db.scalar(
                update(OutboxEvent)
                .where(OutboxEvent.id == item.id, OutboxEvent.locked_at == item.locked_at)
                .values(locked_at=func.now())
                .returning(OutboxEvent.locked_at)
            )
            await db.commit()
        if renewed is None:
            return None
        return _Claimed(item.id, item.topic, item.payload, item.created_at, item.attempts, renewed)

    async def _deliver(self, item: _Claimed) -> None:
        message = OutboxMessage(
            id=item.id,
            topic=item.topic,
            payload=item.payload,
            created_at=item.created_at,
            attempt=item.attempts,
        )
        started = time.monotonic()
        try:
            for handler in self._handlers.get(item.topic, []):
                await handler(message)
        except Exception as exc:
            await self._retry_or_fail(item, exc)
            return
        await self._settle(item, {"dispatched_at": func.now(), "locked_at": None})
        log.debug(
            "outbox_event_dispatched",
            event_id=str(item.id),
            topic=item.topic,
            attempt=item.attempts,
            duration_ms=round((time.monotonic() - started) * 1000),
        )

    async def _retry_or_fail(self, item: _Claimed, exc: Exception) -> None:
        error = type(exc).__name__[:200]
        if item.attempts >= MAX_ATTEMPTS:
            log.error("outbox_event_failed", event_id=str(item.id), topic=item.topic, error=error)
            await self._settle(
                item, {"failed_at": func.now(), "locked_at": None, "last_error": error}
            )
            return
        delay = BACKOFF_SECONDS[min(item.attempts - 1, len(BACKOFF_SECONDS) - 1)]
        log.warning(
            "outbox_event_retry",
            event_id=str(item.id),
            topic=item.topic,
            attempt=item.attempts,
            retry_in_seconds=delay,
            error=error,
        )
        await self._settle(
            item,
            {
                "available_at": func.now() + timedelta(seconds=delay),
                "locked_at": None,
                "last_error": error,
            },
        )

    async def _settle(self, item: _Claimed, values: dict[str, Any]) -> None:
        """Records the outcome, unless another dispatcher took the event over meanwhile."""
        async with self.database.session() as db:
            await db.execute(
                update(OutboxEvent)
                .where(OutboxEvent.id == item.id, OutboxEvent.locked_at == item.locked_at)
                .values(**values)
            )
            await db.commit()

    async def purge(self) -> int:
        """Deletes events dispatched more than ``KEEP_DISPATCHED`` ago, a chunk
        at a time. Failed events stay for an operator (``app.cli outbox``)."""
        total = 0
        while True:
            async with self.database.session() as db:
                old = (
                    select(OutboxEvent.id)
                    .where(OutboxEvent.dispatched_at < func.now() - KEEP_DISPATCHED)
                    .limit(PURGE_CHUNK)
                    .scalar_subquery()
                )
                result = await db.execute(
                    delete(OutboxEvent).where(OutboxEvent.id.in_(old)).returning(OutboxEvent.id)
                )
                count = len(result.all())
                await db.commit()
            total += count
            if count < PURGE_CHUNK:
                return total


# --- operators (python -m app.cli outbox) ------------------------------------------------------


async def failed_events(db: AsyncSession, limit: int = 50) -> list[OutboxEvent]:
    """Events given up on, newest first: their topic, attempts and the kind of error."""
    rows = await db.scalars(
        select(OutboxEvent)
        .where(OutboxEvent.failed_at.is_not(None))
        .order_by(OutboxEvent.failed_at.desc())
        .limit(max(1, min(limit, 500)))
    )
    return list(rows.all())


async def retry_failed(db: AsyncSession, event_id: uuid.UUID | None = None) -> int:
    """Puts one failed event (or all of them) back in line, once whatever broke is fixed.
    Handlers are idempotent, so delivering an event again is safe."""
    query = (
        update(OutboxEvent)
        .where(OutboxEvent.failed_at.is_not(None))
        .values(failed_at=None, attempts=0, available_at=func.now(), locked_at=None)
        .returning(OutboxEvent.id)
    )
    if event_id is not None:
        query = query.where(OutboxEvent.id == event_id)
    count = len((await db.execute(query)).all())
    await db.commit()
    return count
