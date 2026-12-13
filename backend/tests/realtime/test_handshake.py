"""Who may open a realtime connection, and the connection's limits."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from httpx_ws import WebSocketDisconnect
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import UserSession
from app.modules.realtime import gateway
from app.modules.realtime.hub import Connection
from app.modules.realtime.protocol import (
    CLOSE_FORBIDDEN,
    CLOSE_IDLE,
    CLOSE_POLICY,
    CLOSE_RATE_LIMITED,
    CLOSE_TOO_BIG,
    CLOSE_TOO_MANY_CONNECTIONS,
    CLOSE_TRY_LATER,
    CLOSE_UNAUTHORIZED,
    CLOSE_UNSUPPORTED,
    OUTBOUND_QUEUE,
)
from tests.auth.conftest import AuthHarness, open_harness
from tests.discovery.conftest import Student, make_student
from tests.profiles.conftest import new_email
from tests.realtime.conftest import connect, ready


async def test_a_socket_from_another_site_is_refused_before_it_opens(auth: AuthHarness) -> None:
    student = await make_student(auth)
    # The server closes before accepting (Uvicorn answers the upgrade with 403; over
    # ASGI it is a close during the handshake): the other site never gets a socket.
    # anyio may wrap it in a group.
    with pytest.raises((WebSocketDisconnect, BaseExceptionGroup)) as refused:
        async with connect(auth.app, student.cookies, origin="https://evil.example"):
            pytest.fail("the socket opened")
    assert _close_code(refused.value) == CLOSE_FORBIDDEN


def _close_code(error: BaseException) -> int | None:
    if isinstance(error, WebSocketDisconnect):
        return error.code
    if isinstance(error, BaseExceptionGroup):
        for inner in error.exceptions:
            code = _close_code(inner)
            if code is not None:
                return code
    return None


async def test_signed_out_and_unverified_sockets_are_closed_with_a_reason(
    auth: AuthHarness,
) -> None:
    async with connect(auth.app, None) as socket:
        assert await socket.closed() == CLOSE_UNAUTHORIZED
    cookies = auth.client.cookies
    cookies.set("cc_session", "not-a-real-session", domain="testserver")
    async with connect(auth.app, cookies) as socket:
        assert await socket.closed() == CLOSE_UNAUTHORIZED
    auth.client.cookies.clear()
    await auth.sign_in(new_email())  # a college, but no live check yet
    async with connect(auth.app, auth.client.cookies) as socket:
        assert await socket.closed() == CLOSE_FORBIDDEN


async def test_a_student_connects_and_is_answered(auth: AuthHarness) -> None:
    student = await make_student(auth)
    async with ready(auth.app, student.cookies) as socket:
        await socket.send(type="ping")
        pong = await socket.next("pong")
        assert set(pong) == {"type", "at"}


async def _connect_once(app: FastAPI, student: Student) -> None:
    async with ready(app, student.cookies):
        pass


async def test_a_burst_of_first_connections_of_the_day_does_not_lock_up_the_pool(
    db_engine: AsyncEngine, media_bucket: str
) -> None:
    """The same as a burst of requests (tests/auth/test_sessions.py): no socket
    holds one connection while it waits for another."""
    async for auth in open_harness(
        db_engine,
        database_pool_size=2,
        database_max_overflow=0,
        database_pool_timeout_seconds=3,
    ):
        students = [await make_student(auth) for _ in range(4)]
        two_days_ago = datetime.now(UTC) - timedelta(days=2)
        await auth.db.execute(update(UserSession).values(last_seen_at=two_days_ago))
        await auth.db.commit()
        await asyncio.gather(*(_connect_once(auth.app, student) for student in students))


@pytest.mark.parametrize(
    ("frame", "code"),
    [
        ("text-too-big", CLOSE_TOO_BIG),
        ("binary", CLOSE_UNSUPPORTED),
        ("not-json", CLOSE_POLICY),
        ("unknown-command", CLOSE_POLICY),
    ],
)
async def test_frames_outside_the_protocol_close_the_connection(
    auth: AuthHarness, frame: str, code: int
) -> None:
    student = await make_student(auth)
    async with ready(auth.app, student.cookies) as socket:
        if frame == "text-too-big":
            await socket.ws.send_text('{"type":"ping","pad":"' + "x" * 5000 + '"}')
        elif frame == "binary":
            await socket.ws.send_bytes(b"\x00\x01")
        elif frame == "not-json":
            await socket.ws.send_text("hello")
        else:
            await socket.send(type="gossip", about="someone")
        assert await socket.closed() == code


async def test_too_many_messages_close_the_connection(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(gateway, "RATE_MAX_MESSAGES", 3)
    student = await make_student(auth)
    async with ready(auth.app, student.cookies) as socket:
        for _ in range(4):
            await socket.send(type="ping")
        assert await socket.closed() == CLOSE_RATE_LIMITED


async def test_a_silent_connection_is_closed(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(gateway, "IDLE_TIMEOUT_SECONDS", 0.3)
    student = await make_student(auth)
    async with ready(auth.app, student.cookies) as socket:
        assert await socket.closed() == CLOSE_IDLE


async def test_connections_per_student_are_capped(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(gateway, "MAX_CONNECTIONS_PER_USER", 1)
    student = await make_student(auth)
    async with ready(auth.app, student.cookies), connect(auth.app, student.cookies) as second:
        assert await second.closed() == CLOSE_TOO_MANY_CONNECTIONS


def test_a_connection_that_falls_behind_is_closed_not_buffered() -> None:
    import uuid

    connection = Connection(user_id=uuid.uuid4(), session_id=uuid.uuid4())
    for n in range(OUTBOUND_QUEUE):
        connection.send({"type": "pong", "n": n})
    assert not connection.closing.is_set()
    connection.send({"type": "pong", "n": "one too many"})
    assert connection.closing.is_set()
    assert connection.close_code == CLOSE_TRY_LATER
    assert connection.outbound.empty()  # dropped; it reconnects and re-reads
