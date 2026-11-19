"""The transactional outbox: an event exists exactly when its change does, and is
delivered at least once."""

from __future__ import annotations

import asyncio
import uuid
from collections import Counter
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import cast

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.database import Database
from app.db.models import OutboxEvent
from app.infra import outbox
from app.infra.outbox import OutboxDispatcher, OutboxMessage, emit
from tests.conftest import make_settings


@pytest.fixture
async def database(db_engine: AsyncEngine) -> AsyncIterator[Database]:
    database = Database(make_settings())
    try:
        yield database
    finally:
        await database.dispose()


async def _emit(database: Database, *topics: str, commit: bool = True) -> None:
    async with database.session() as db:
        for topic in topics:
            emit(db, topic, {"n": topic})
        if commit:
            await db.commit()
        else:
            await db.rollback()


async def _rows(database: Database) -> list[OutboxEvent]:
    async with database.session() as db:
        return list((await db.scalars(select(OutboxEvent).order_by(OutboxEvent.id))).all())


class Recorder:
    """An idempotent handler: its effect happens once per event id, however often
    the event arrives."""

    def __init__(self) -> None:
        self.calls: Counter[uuid.UUID] = Counter()
        self.effects: set[uuid.UUID] = set()

    async def __call__(self, message: OutboxMessage) -> None:
        self.calls[message.id] += 1
        self.effects.add(message.id)


async def test_an_event_exists_only_if_its_transaction_commits(database: Database) -> None:
    await _emit(database, "test.rolled_back", commit=False)
    assert await _rows(database) == []
    await _emit(database, "test.committed")
    (row,) = await _rows(database)
    assert row.topic == "test.committed"
    assert row.payload == {"n": "test.committed"}
    assert row.dispatched_at is None


async def test_events_reach_every_handler_for_their_topic_once(database: Database) -> None:
    dispatcher = OutboxDispatcher(database)
    first, second, other = Recorder(), Recorder(), Recorder()
    dispatcher.register("test.a", first)
    dispatcher.register("test.a", second)
    dispatcher.register("test.b", other)
    await _emit(database, "test.a", "test.b", "test.none")
    assert await dispatcher.drain() == 3
    assert list(first.calls.values()) == [1]
    assert list(second.calls.values()) == [1]
    assert list(other.calls.values()) == [1]
    rows = await _rows(database)
    assert all(row.dispatched_at is not None for row in rows)  # no handler: dispatched too
    assert await dispatcher.drain() == 0


async def test_a_failing_handler_is_retried_then_given_up_on(
    database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    dispatcher = OutboxDispatcher(database)
    attempts: list[int] = []

    async def broken(message: OutboxMessage) -> None:
        attempts.append(message.attempt)
        raise ConnectionError("the gateway is down")

    dispatcher.register("test.flaky", broken)
    await _emit(database, "test.flaky")
    assert await dispatcher.drain() == 1
    (row,) = await _rows(database)
    assert row.dispatched_at is None
    assert row.failed_at is None
    assert row.attempts == 1
    assert row.last_error == "ConnectionError"  # the kind of error, never its message
    assert await dispatcher.drain() == 0  # retried later: not yet due

    async with database.session() as db:  # time passes
        await db.execute(update(OutboxEvent).values(available_at=func.now()))
        await db.commit()
    monkeypatch.setattr(outbox, "BACKOFF_SECONDS", (0,))
    while await dispatcher.drain():
        pass
    (row,) = await _rows(database)
    assert row.failed_at is not None
    assert row.attempts == outbox.MAX_ATTEMPTS
    assert attempts == list(range(1, outbox.MAX_ATTEMPTS + 1))


# Far more than any real skew, so these can't pass by luck. Two machines' clocks
# always disagree a little; a Docker VM's was measured swinging over a second.
APP_CLOCK_OFF_BY = [timedelta(minutes=-5), timedelta(minutes=5)]


def _app_clock_off_by(monkeypatch: pytest.MonkeyPatch, offset: timedelta) -> None:
    skewed = SimpleNamespace(now=lambda tz: datetime.now(tz) + offset)
    monkeypatch.setattr(outbox, "datetime", skewed)


@pytest.mark.parametrize("offset", APP_CLOCK_OFF_BY)
async def test_an_event_is_due_as_soon_as_it_commits_whatever_the_apps_clock_says(
    database: Database, monkeypatch: pytest.MonkeyPatch, offset: timedelta
) -> None:
    """`available_at` defaults to the database's now(). Judged against the app's
    clock, a database running ahead makes a new event look not due yet: the wake
    on commit finds nothing, and the event waits for the next poll."""
    _app_clock_off_by(monkeypatch, offset)
    dispatcher = OutboxDispatcher(database)
    recorder = Recorder()
    dispatcher.register("test.skew", recorder)
    await _emit(database, "test.skew")
    assert await dispatcher.drain() == 1
    assert len(recorder.effects) == 1


@pytest.mark.parametrize("offset", APP_CLOCK_OFF_BY)
async def test_a_retry_waits_its_backoff_whatever_the_apps_clock_says(
    database: Database, monkeypatch: pytest.MonkeyPatch, offset: timedelta
) -> None:
    _app_clock_off_by(monkeypatch, offset)
    dispatcher = OutboxDispatcher(database)

    async def broken(message: OutboxMessage) -> None:
        raise ConnectionError("the gateway is down")

    dispatcher.register("test.flaky", broken)
    await _emit(database, "test.flaky")
    assert await dispatcher.drain() == 1
    async with database.session() as db:
        wait = cast(timedelta, await db.scalar(select(OutboxEvent.available_at - func.now())))
    assert timedelta(0) < wait <= timedelta(seconds=outbox.BACKOFF_SECONDS[0])


@pytest.mark.parametrize("offset", APP_CLOCK_OFF_BY)
async def test_an_operators_retry_is_due_at_once_whatever_the_apps_clock_says(
    database: Database, monkeypatch: pytest.MonkeyPatch, offset: timedelta
) -> None:
    _app_clock_off_by(monkeypatch, offset)
    monkeypatch.setattr(outbox, "MAX_ATTEMPTS", 1)
    dispatcher = OutboxDispatcher(database)
    working = False

    async def recovers(message: OutboxMessage) -> None:
        if not working:
            raise ConnectionError("the gateway is down")

    dispatcher.register("test.flaky", recovers)
    await _emit(database, "test.flaky")
    assert await dispatcher.drain() == 1
    (row,) = await _rows(database)
    assert row.failed_at is not None

    working = True
    async with database.session() as db:
        assert await outbox.retry_failed(db) == 1
    assert await dispatcher.drain() == 1
    (row,) = await _rows(database)
    assert row.dispatched_at is not None


async def test_two_dispatchers_never_deliver_the_same_event(database: Database) -> None:
    recorder = Recorder()
    dispatchers = [OutboxDispatcher(database), OutboxDispatcher(database)]
    for dispatcher in dispatchers:
        dispatcher.register("test.busy", recorder)
    await _emit(database, *(["test.busy"] * 60))
    delivered = await asyncio.gather(*(d.drain() for d in dispatchers))
    assert sum(delivered) == 60
    assert len(recorder.calls) == 60
    assert set(recorder.calls.values()) == {1}


async def test_a_crash_after_the_handler_redelivers_and_the_effect_happens_once(
    database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    recorder = Recorder()
    crashing = OutboxDispatcher(database)
    crashing.register("test.crash", recorder)

    class ProcessDied(BaseException):
        """A process killed mid-event runs no handler of its own, so it can't
        hand the event back: modelled as what ``except Exception`` doesn't
        catch. (An ordinary error, such as the database dropping, is handed
        back at once: test_a_batch_cut_off_by_the_database_is_handed_back_at_once.)"""

    async def died(*_args: object) -> None:
        raise ProcessDied

    monkeypatch.setattr(crashing, "_settle", died)
    await _emit(database, "test.crash")
    with pytest.raises(ProcessDied):
        await crashing.drain()
    (row,) = await _rows(database)
    assert row.dispatched_at is None
    assert row.locked_at is not None

    survivor = OutboxDispatcher(database)
    survivor.register("test.crash", recorder)
    assert await survivor.drain() == 0  # still locked by the dead dispatcher
    monkeypatch.setattr(outbox, "STALE_AFTER", timedelta(0))
    assert await survivor.drain() == 1
    assert list(recorder.calls.values()) == [2]  # delivered twice…
    assert len(recorder.effects) == 1  # …but the idempotent effect happened once
    (row,) = await _rows(database)
    assert row.dispatched_at is not None


async def test_a_commit_wakes_the_dispatcher_at_once(
    database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(outbox, "POLL_SECONDS", 60.0)
    dispatcher = OutboxDispatcher(database)
    arrived = asyncio.Event()

    async def handler(_message: OutboxMessage) -> None:
        arrived.set()

    dispatcher.register("test.wake", handler)
    task = asyncio.create_task(dispatcher.run())
    try:
        await asyncio.sleep(0.2)  # it has polled once and is waiting
        await _emit(database, "test.wake")
        await asyncio.wait_for(arrived.wait(), timeout=5)
    finally:
        dispatcher.stop()
        await task


async def test_dispatched_events_are_purged_after_a_week(database: Database) -> None:
    dispatcher = OutboxDispatcher(database)
    await _emit(database, "test.old", "test.recent")
    await dispatcher.drain()
    async with database.session() as db:
        await db.execute(
            update(OutboxEvent)
            .where(OutboxEvent.topic == "test.old")
            .values(dispatched_at=datetime.now(UTC) - timedelta(days=8))
        )
        await db.commit()
    assert await dispatcher.purge() == 1
    assert [row.topic for row in await _rows(database)] == ["test.recent"]


async def test_operators_can_list_and_retry_failed_events(
    database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(outbox, "MAX_ATTEMPTS", 1)
    dispatcher = OutboxDispatcher(database)
    healthy = Recorder()

    async def broken(_message: OutboxMessage) -> None:
        raise TimeoutError

    dispatcher.register("test.broken", broken)
    await _emit(database, "test.broken", "test.broken")
    await dispatcher.drain()
    async with database.session() as db:
        failed = await outbox.failed_events(db)
        assert [event.last_error for event in failed] == ["TimeoutError", "TimeoutError"]
        assert await outbox.retry_failed(db, failed[0].id) == 1
    fixed = OutboxDispatcher(database)
    fixed.register("test.broken", healthy)
    assert await fixed.drain() == 1
    async with database.session() as db:
        assert await outbox.retry_failed(db) == 1  # the other one
    assert await fixed.drain() == 1
    assert len(healthy.calls) == 2
    async with database.session() as db:
        assert await outbox.failed_events(db) == []


def test_the_cli_takes_outbox_commands() -> None:
    from app.cli import _parser

    assert _parser().parse_args(["outbox", "retry", "--all"]).all is True
    with pytest.raises(SystemExit):
        _parser().parse_args(["outbox", "retry"])


async def test_the_running_dispatcher_purges_old_events_itself(database: Database) -> None:
    """OUTBOX-001: purge() existed and nothing called it, so the table only grew."""
    dispatcher = OutboxDispatcher(database)
    await _emit(database, "test.ancient")
    await dispatcher.drain()
    async with database.session() as db:
        await db.execute(
            update(OutboxEvent).values(dispatched_at=datetime.now(UTC) - timedelta(days=8))
        )
        await db.commit()
    task = asyncio.create_task(dispatcher.run())
    try:
        for _ in range(50):
            if await _rows(database) == []:
                break
            await asyncio.sleep(0.1)
        assert await _rows(database) == []
    finally:
        dispatcher.stop()
        await task


async def test_a_batch_cut_off_by_the_database_is_handed_back_at_once(
    database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    """B1: events claimed and not settled when the database dropped sat locked
    for the stale timeout (two minutes) before anyone tried them again."""
    dispatcher = OutboxDispatcher(database)
    recorder = Recorder()
    dispatcher.register("test.cut", recorder)
    await _emit(database, "test.cut", "test.cut")
    real_settle = dispatcher._settle
    calls = {"n": 0}

    async def drops_once(item: outbox._Claimed, values: dict[str, object]) -> None:
        calls["n"] += 1
        if calls["n"] == 1:
            raise OSError("connection reset")
        await real_settle(item, values)

    monkeypatch.setattr(dispatcher, "_settle", drops_once)
    with pytest.raises(OSError, match="connection reset"):
        await dispatcher.dispatch_batch()

    rows = await _rows(database)
    assert [row.locked_at for row in rows] == [None, None]  # handed back, not held
    assert [row.attempts for row in rows] == [0, 0]  # and no attempt spent
    assert await dispatcher.drain() == 2
    assert all(row.dispatched_at is not None for row in await _rows(database))
