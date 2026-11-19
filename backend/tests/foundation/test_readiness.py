"""Readiness against the real local services (and with them unreachable)."""

from __future__ import annotations

import pytest

from tests.conftest import make_settings, running_app

pytestmark = pytest.mark.integration

UNREACHABLE_DB = "postgresql+asyncpg://nobody:nothing@127.0.0.1:1/none"
UNREACHABLE_REDIS = "redis://127.0.0.1:1/0"


async def test_ready_when_dependencies_are_up() -> None:
    async with running_app(make_settings()) as (_app, client):
        response = await client.get("/health/ready")
    assert response.status_code == 200, response.text
    assert response.json() == {
        "status": "ready",
        "checks": {"database": "ok", "redis": "ok", "realtime": "ok"},
    }


async def test_not_ready_when_database_is_down() -> None:
    settings = make_settings(database_url=UNREACHABLE_DB, database_connect_timeout_seconds=1)
    async with running_app(settings) as (_app, client):
        live = await client.get("/health/live")
        ready = await client.get("/health/ready")
    assert live.status_code == 200  # the process itself is fine
    assert ready.status_code == 503
    assert ready.json()["checks"] == {"database": "unavailable", "redis": "ok", "realtime": "ok"}


async def test_not_ready_when_redis_is_down() -> None:
    settings = make_settings(redis_url=UNREACHABLE_REDIS, redis_timeout_seconds=0.5)
    async with running_app(settings) as (_app, client):
        ready = await client.get("/health/ready")
    assert ready.status_code == 503
    assert ready.json()["checks"] == {"database": "ok", "redis": "unavailable", "realtime": "ok"}
