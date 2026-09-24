"""Application boot, error contract, middleware and OpenAPI."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import httpx
import pytest
from fastapi import APIRouter, FastAPI
from pydantic import BaseModel, Field

from app.core.errors import AppError
from app.main import create_app
from tests.conftest import TEST_ORIGIN, make_settings, running_app


class _Echo(BaseModel):
    name: str = Field(min_length=2)
    count: int


def _with_test_routes(app: FastAPI) -> FastAPI:
    router = APIRouter(prefix="/v1/_test")

    @router.post("/echo")
    async def echo(body: _Echo) -> _Echo:
        return body

    @router.get("/boom")
    async def boom() -> None:
        raise RuntimeError("secret internal detail: password=hunter2")

    @router.get("/conflict")
    async def conflict() -> None:
        raise AppError(409, "already_exists", "It already exists.")

    app.include_router(router)
    return app


async def test_live_is_ok_without_auth(client: httpx.AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_malformed_json_is_400_problem() -> None:
    app = _with_test_routes(create_app(make_settings()))
    async with running_app(app=app) as (_app, client):
        response = await client.post(
            "/v1/_test/echo", content=b"{not json", headers={"Content-Type": "application/json"}
        )
    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["code"] == "malformed_request"
    assert body["type"] == "urn:campus-crush:problem:malformed_request"
    assert body["requestId"] == response.headers["x-request-id"]


async def test_validation_error_is_422_with_fields() -> None:
    app = _with_test_routes(create_app(make_settings()))
    async with running_app(app=app) as (_app, client):
        response = await client.post("/v1/_test/echo", json={"name": "x", "count": "many"})
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "validation_failed"
    assert set(body["fields"]) == {"name", "count"}
    assert "many" not in response.text  # submitted values are never echoed back


async def test_app_error_keeps_its_code() -> None:
    app = _with_test_routes(create_app(make_settings()))
    async with running_app(app=app) as (_app, client):
        response = await client.get("/v1/_test/conflict")
    assert response.status_code == 409
    assert response.json()["code"] == "already_exists"


async def test_unknown_route_and_method_are_problems(client: httpx.AsyncClient) -> None:
    missing = await client.get("/v1/nothing-here")
    assert missing.status_code == 404
    assert missing.json()["code"] == "not_found"
    wrong_method = await client.post("/health/live")
    assert wrong_method.status_code == 405
    assert wrong_method.json()["code"] == "method_not_allowed"


@pytest.mark.parametrize("env", ["test", "production"])
async def test_unhandled_errors_never_leak_details(env: str) -> None:
    overrides = (
        {
            "app_env": "production",
            "cors_allowed_origins": "https://app.example.com",
            "redis_url": "rediss://cache.example.invalid:6379",
        }
        if env == "production"
        else {}
    )
    app = _with_test_routes(create_app(make_settings(**overrides)))
    async with running_app(app=app) as (_app, client):
        response = await client.get("/v1/_test/boom")
    assert response.status_code == 500
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["code"] == "internal_error"
    assert "hunter2" not in response.text
    assert "RuntimeError" not in response.text
    assert "Traceback" not in response.text
    assert body["requestId"] == response.headers["x-request-id"]


async def test_request_id_is_echoed_generated_and_sanitized(client: httpx.AsyncClient) -> None:
    supplied = "req-" + uuid.uuid4().hex
    echoed = await client.get("/health/live", headers={"X-Request-ID": supplied})
    assert echoed.headers["x-request-id"] == supplied

    generated = await client.get("/health/live")
    assert len(generated.headers["x-request-id"]) == 32

    hostile = await client.get("/health/live", headers={"X-Request-ID": "bad id\r\nX-Evil: 1"})
    assert hostile.headers["x-request-id"] != "bad id\r\nX-Evil: 1"
    assert "x-evil" not in hostile.headers


async def test_security_headers(client: httpx.AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["content-security-policy"].startswith("default-src 'none'")
    assert response.headers["cache-control"] == "no-store"
    assert "strict-transport-security" not in response.headers  # HSTS only when deployed


async def test_hsts_when_deployed() -> None:
    settings = make_settings(
        app_env="staging",
        cors_allowed_origins="https://staging.example.com",
        redis_url="rediss://cache.example.invalid:6379",
    )
    async with running_app(settings) as (_app, client):
        response = await client.get("/health/live")
    assert "max-age=31536000" in response.headers["strict-transport-security"]


async def test_cors_allows_configured_origin_only(client: httpx.AsyncClient) -> None:
    allowed = await client.options(
        "/health/live",
        headers={"Origin": TEST_ORIGIN, "Access-Control-Request-Method": "GET"},
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == TEST_ORIGIN
    assert allowed.headers["access-control-allow-credentials"] == "true"

    denied = await client.options(
        "/health/live",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in denied.headers

    simple = await client.get("/health/live", headers={"Origin": "https://evil.example.com"})
    assert "access-control-allow-origin" not in simple.headers


async def test_body_size_limit() -> None:
    app = _with_test_routes(create_app(make_settings(request_max_body_bytes=2048)))
    async with running_app(app=app) as (_app, client):
        big = await client.post(
            "/v1/_test/echo",
            content=b'{"name": "' + b"x" * 4096 + b'", "count": 1}',
            headers={"Content-Type": "application/json"},
        )
        assert big.status_code == 413
        assert big.json()["code"] == "payload_too_large"

        async def chunks() -> AsyncIterator[bytes]:
            yield b'{"name": "'
            yield b"x" * 4096
            yield b'", "count": 1}'

        chunked = await client.post(
            "/v1/_test/echo", content=chunks(), headers={"Content-Type": "application/json"}
        )
        assert chunked.status_code == 413


async def test_openapi_is_generated_outside_production(client: httpx.AsyncClient) -> None:
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    assert spec["openapi"].startswith("3.")
    assert "/health/ready" in spec["paths"]
    docs = await client.get("/docs")
    assert docs.status_code == 200


async def test_docs_are_off_in_production() -> None:
    settings = make_settings(
        app_env="production",
        cors_allowed_origins="https://app.example.com",
        redis_url="rediss://cache.example.invalid:6379",
    )
    async with running_app(settings) as (_app, client):
        assert (await client.get("/openapi.json")).status_code == 404
        assert (await client.get("/docs")).status_code == 404


async def test_graceful_shutdown_closes_pools(monkeypatch: pytest.MonkeyPatch) -> None:
    closed: list[str] = []
    from app.db.database import Database
    from app.infra.redis import RedisProvider

    original_dispose = Database.dispose
    original_close = RedisProvider.close

    async def dispose(self: Database) -> None:
        closed.append("database")
        await original_dispose(self)

    async def close(self: RedisProvider) -> None:
        closed.append("redis")
        await original_close(self)

    monkeypatch.setattr(Database, "dispose", dispose)
    monkeypatch.setattr(RedisProvider, "close", close)

    async with running_app(make_settings()) as (_app, client):
        assert (await client.get("/health/live")).status_code == 200
        assert closed == []
    assert sorted(closed) == ["database", "redis"]
