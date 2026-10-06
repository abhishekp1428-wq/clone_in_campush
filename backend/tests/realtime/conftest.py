"""Realtime tests: WebSockets to the in-process app (httpx-ws over ASGI), as real
students made through the API, with outbox events delivered by the test."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import FastAPI
from httpx_ws import AsyncWebSocketSession, WebSocketDisconnect, aconnect_ws
from httpx_ws.transport import ASGIWebSocketTransport

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.conftest import TEST_ORIGIN

WAIT = 5.0


class Socket:
    """One app's realtime connection, as a test drives it."""

    def __init__(self, ws: AsyncWebSocketSession) -> None:
        self.ws = ws

    async def send(self, **command: Any) -> None:
        await self.ws.send_json(command)

    async def next(self, *types: str, within: float = WAIT) -> dict[str, Any]:
        """The next event of one of ``types`` (others are skipped)."""
        deadline = time.monotonic() + within
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(f"no {types} within {within}s")
            message: dict[str, Any] = await self.ws.receive_json(timeout=remaining)
            if not types or message["type"] in types:
                return message

    async def silent(self, *types: str, for_seconds: float = 0.5) -> None:
        """Nothing of ``types`` arrives for a while."""
        try:
            message = await self.next(*types, within=for_seconds)
        except TimeoutError:
            return
        raise AssertionError(f"unexpected {message}")

    async def closed(self, within: float = WAIT) -> int:
        """Waits for the server to close the connection; returns its code."""
        deadline = time.monotonic() + within
        try:
            while time.monotonic() < deadline:
                await self.ws.receive_json(timeout=max(0.01, deadline - time.monotonic()))
        except WebSocketDisconnect as closed:
            return closed.code
        raise AssertionError("the connection stayed open")

    async def presence(self, duo_id: str, within: float = WAIT) -> dict[str, Any]:
        """The next presence update about ``duo_id``."""
        deadline = time.monotonic() + within
        while True:
            update = await self.next("presence:update", within=deadline - time.monotonic())
            if update["duoId"] == duo_id:
                return update


@asynccontextmanager
async def connect(
    app: FastAPI, cookies: httpx.Cookies | None, *, origin: str = TEST_ORIGIN
) -> AsyncIterator[Socket]:
    """Opens a realtime connection to ``app`` with these cookies (a student's session)."""
    transport = ASGIWebSocketTransport(app=app)
    ws: AsyncWebSocketSession
    async with (
        httpx.AsyncClient(
            transport=transport, base_url="http://testserver", cookies=cookies
        ) as client,
        aconnect_ws(
            "/v1/realtime",
            client,
            headers={"Origin": origin},
            keepalive_ping_interval_seconds=None,
        ) as ws,
    ):
        yield Socket(ws)


@asynccontextmanager
async def ready(app: FastAPI, cookies: httpx.Cookies | None) -> AsyncIterator[Socket]:
    """A connection that the server has accepted and said ``ready`` on."""
    async with connect(app, cookies) as socket:
        assert (await socket.next("ready"))["type"] == "ready"
        yield socket


async def deliver(harness: AuthHarness) -> None:
    """Delivers committed outbox events (tests run the dispatcher themselves)."""
    await harness.app.state.outbox.drain()


async def subscribed(app: FastAPI) -> None:
    await asyncio.wait_for(app.state.realtime.wait_subscribed(), WAIT)
