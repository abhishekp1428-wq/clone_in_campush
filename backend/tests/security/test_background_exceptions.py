"""Every place a background loop logs a failure, made to fail with a secret in
the exception's message: housekeeping, the outbox dispatcher, the media worker
(its loop and a single job) and the realtime listener (one bad envelope, and
the subscription itself).

Each must still say what failed and where (the type, and frames), and never
what the exception said.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

import pytest
from redis.asyncio import Redis

from app.infra import outbox
from app.infra.housekeeping import Housekeeper, Job
from app.infra.outbox import OutboxDispatcher
from app.infra.storage import ObjectStorage
from app.modules.media import worker as media_worker
from app.modules.media.worker import MediaProcessor
from app.modules.realtime import hub as realtime_hub
from app.modules.realtime.hub import RealtimeHub, publish
from tests.auth.conftest import AuthHarness
from tests.conftest import TEST_REDIS_URL, make_settings
from tests.media.helpers import processor, upload
from tests.profiles.conftest import verified_student
from tests.security.conftest import Captured, capture

ANSWER = "Zebra-crossing-secret-answer-7f3a"
EMAIL = "riya.k-secret@mitsgwl.ac.in"
WAIT = 5.0


class _FaultError(Exception):
    pass


class _NoDatabase:
    """Enough of ``Database`` for a loop whose work is replaced."""

    @asynccontextmanager
    async def session(self) -> AsyncIterator[None]:
        yield None


class _FastSleep:
    """The module's ``asyncio``, with the back-off after a lost database cut to nothing."""

    def __getattr__(self, name: str) -> Any:
        return getattr(asyncio, name)

    @staticmethod
    async def sleep(_seconds: float) -> None:
        await asyncio.sleep(0)


async def _until(logs: Captured, event: str) -> dict[str, Any]:
    async def seen() -> dict[str, Any]:
        while True:
            found = logs.events(event)
            if found:
                return found[-1]
            await asyncio.sleep(0.01)

    return await asyncio.wait_for(seen(), WAIT)


def _assert_safe(logs: Captured, line: dict[str, Any], error_type: str) -> None:
    assert ANSWER not in logs.text
    assert EMAIL not in logs.text
    assert line["error_type"] == error_type
    assert error_type in line["exception"]
    assert " in " in line["exception"]  # frames: file:line in function


async def _run_until(
    logs: Captured, event: str, run: Awaitable[None], stop: Callable[[], None]
) -> dict[str, Any]:
    task = asyncio.ensure_future(run)
    try:
        return await _until(logs, event)
    finally:
        stop()
        await asyncio.wait_for(task, WAIT)


# --- housekeeping (infra/housekeeping.py) ---------------------------------------------------


async def test_a_failing_housekeeping_job(capsys: pytest.CaptureFixture[str]) -> None:
    async def seal(_db: object) -> int:
        raise _FaultError(f"could not expire {ANSWER} for {EMAIL}")

    keeper = Housekeeper(_NoDatabase(), [Job("seal", 3600, seal)])  # type: ignore[arg-type]
    logs = capture(capsys)
    line = await _run_until(logs, "housekeeping_job_failed", keeper.run(), keeper.stop)
    assert line["job"] == "seal"
    _assert_safe(logs, line, "_FaultError")


async def test_housekeeping_waiting_for_the_database(
    capsys: pytest.CaptureFixture[str],
) -> None:
    async def seal(_db: object) -> int:
        raise ConnectionRefusedError(f"refused for {EMAIL}")

    keeper = Housekeeper(_NoDatabase(), [Job("seal", 3600, seal)])  # type: ignore[arg-type]
    logs = capture(capsys)
    line = await _run_until(logs, "housekeeping_waiting_db", keeper.run(), keeper.stop)
    assert line["error"] == "ConnectionRefusedError"
    assert EMAIL not in logs.text


# --- the outbox dispatcher (infra/outbox.py) -------------------------------------------------


async def test_the_outbox_dispatcher_loop(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    dispatcher = OutboxDispatcher(_NoDatabase())  # type: ignore[arg-type]

    async def broken() -> int:
        raise _FaultError(f"payload {ANSWER} for {EMAIL}")

    monkeypatch.setattr(dispatcher, "dispatch_batch", broken)
    logs = capture(capsys)
    line = await _run_until(logs, "outbox_dispatcher_error", dispatcher.run(), dispatcher.stop)
    _assert_safe(logs, line, "_FaultError")


async def test_the_outbox_dispatcher_waiting_for_the_database(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    dispatcher = OutboxDispatcher(_NoDatabase())  # type: ignore[arg-type]

    async def unreachable() -> int:
        raise ConnectionRefusedError(f"refused for {EMAIL}")

    monkeypatch.setattr(dispatcher, "dispatch_batch", unreachable)
    monkeypatch.setattr(outbox, "asyncio", _FastSleep())
    logs = capture(capsys)
    line = await _run_until(logs, "outbox_dispatcher_waiting_db", dispatcher.run(), dispatcher.stop)
    assert line["error"] == "ConnectionRefusedError"
    assert EMAIL not in logs.text


# --- the media worker (modules/media/worker.py) ---------------------------------------------


def _bare_processor() -> MediaProcessor:
    settings = make_settings()
    return MediaProcessor(
        _NoDatabase(),  # type: ignore[arg-type]
        ObjectStorage(settings),
        None,  # type: ignore[arg-type]
        settings,
    )


async def test_the_media_worker_loop(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    worker = _bare_processor()

    async def broken() -> bool:
        raise _FaultError(f"photo of {EMAIL}")

    monkeypatch.setattr(worker, "process_next", broken)
    logs = capture(capsys)
    line = await _run_until(logs, "media_worker_error", worker.run(), worker.stop)
    _assert_safe(logs, line, "_FaultError")


async def test_the_media_worker_waiting_for_the_database(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    worker = _bare_processor()

    async def unreachable() -> bool:
        raise ConnectionRefusedError(f"refused for {EMAIL}")

    monkeypatch.setattr(worker, "process_next", unreachable)
    monkeypatch.setattr(media_worker, "asyncio", _FastSleep())
    logs = capture(capsys)
    line = await _run_until(logs, "media_worker_waiting_db", worker.run(), worker.stop)
    assert line["error"] == "ConnectionRefusedError"
    assert EMAIL not in logs.text


class _BrokenStore(ObjectStorage):
    async def read(self, key: str, max_bytes: int) -> bytes | None:
        raise _FaultError(f"could not read {key} for {EMAIL}")


async def test_one_media_job_failing(auth: AuthHarness, capsys: pytest.CaptureFixture[str]) -> None:
    """The object key names the student; the message quotes it."""
    student = await verified_student(auth)
    worker = processor(auth)
    worker.storage = _BrokenStore(auth.app.state.settings, client=worker.storage.client)
    await upload(auth)
    logs = capture(capsys)
    await worker.drain()
    line = logs.event("media_job_error")
    _assert_safe(logs, line, "_FaultError")
    assert student["user"]["id"] not in logs.text  # the key would have carried it


# --- the realtime listener (modules/realtime/hub.py) ----------------------------------------


async def test_one_realtime_envelope_failing(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    hub = RealtimeHub(make_settings())

    def broken(envelope: dict[str, Any]) -> None:
        raise _FaultError(f"could not deliver {json.dumps(envelope)}")

    monkeypatch.setattr(hub, "deliver", broken)
    await hub.start()
    redis = Redis.from_url(TEST_REDIS_URL)
    try:
        await asyncio.wait_for(hub.wait_subscribed(), WAIT)
        logs = capture(capsys)
        envelope = {"kind": "event", "users": [str(uuid.uuid4())], "event": {"text": ANSWER}}
        await publish(redis, envelope)
        line = await _until(logs, "realtime_delivery_failed")
        _assert_safe(logs, line, "_FaultError")
    finally:
        await redis.aclose()
        await hub.stop()


class _BrokenPubSub:
    async def subscribe(self, *_channels: str) -> None:
        raise _FaultError(f"subscription refused for {EMAIL}")

    async def aclose(self) -> None:
        return None


async def test_the_realtime_listener_failing(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    hub = RealtimeHub(make_settings())
    monkeypatch.setattr(hub._client, "pubsub", lambda **_kw: _BrokenPubSub())
    monkeypatch.setattr(realtime_hub, "RESUBSCRIBE_SECONDS", 0.01)
    logs = capture(capsys)
    await hub.start()
    try:
        line = await _until(logs, "realtime_listener_failed")
        _assert_safe(logs, line, "_FaultError")
    finally:
        await hub.stop()
