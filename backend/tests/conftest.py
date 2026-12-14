"""Shared test fixtures.

Integration tests talk to the real local services started with
``docker compose up -d`` (PostgreSQL database ``campus_crush_test`` and Redis
logical database 15). They never touch the development database. If the
services are down, those tests fail loudly; they are never skipped silently.
"""

from __future__ import annotations

import os
import tempfile
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings
from app.main import create_app

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test",
)
TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")
TEST_ORIGIN = "http://localhost:5173"
TEST_AUTH_SECRET = "test-only-auth-secret-0123456789abcdef"
# Where the outbox transport writes test emails (most tests capture them in memory).
TEST_EMAIL_OUTBOX = str(Path(tempfile.gettempdir()) / "campus-crush-test-mail")
TEST_FIELD_KEYS = "t1:test-only-field-encryption-key-0123456789abcdef"
# The docker compose object store (RustFS); tests use their own bucket.
TEST_S3_ENDPOINT = os.environ.get("TEST_S3_ENDPOINT", "http://127.0.0.1:9000")
# Overridable, like the database and Redis above, so a second worktree's suite can
# run beside this one without emptying its bucket.
TEST_MEDIA_BUCKET = os.environ.get("TEST_MEDIA_BUCKET", "campus-crush-media-test")
TEST_S3_ACCESS_KEY = "campus-crush-local"
TEST_S3_SECRET_KEY = "campus-crush-local-only"

# Nothing in the process environment may leak into test settings.
for _name in list(os.environ):
    if _name.upper() in {
        "APP_ENV",
        "DATABASE_URL",
        "REDIS_URL",
        "CORS_ALLOWED_ORIGINS",
        "AUTH_SECRET",
        "FIELD_ENCRYPTION_KEYS",
        "GOOGLE_CLIENT_ID",
        "EPIDEMIC_SOUND_API_KEY",
        "EMAIL_TRANSPORT",
        "EMAIL_OUTBOX_DIR",
    } or _name.upper().startswith("MEDIA_"):
        del os.environ[_name]


def deployed_overrides(env: str = "production") -> dict[str, Any]:
    """Valid settings for a deployed environment (TLS everywhere, https origins).
    The hosts don't resolve; tests using them never connect."""
    return {
        "app_env": env,
        "cors_allowed_origins": "https://app.example.com",
        "database_url": "postgresql+asyncpg://app:pw@db.example.invalid:5432/cc?ssl=require",
        "redis_url": "rediss://cache.example.invalid:6379",
        "auth_secret": "9f2c1e7a4b8d3f60c5a1e9b7d2f4a8c6e1b3d5f7a9c2e4b6d8f0a1c3e5b7d9f1",
        "email_transport": "ses",
        "ses_region": "ap-south-1",
        "liveness_provider": "face_challenge",
        "field_encryption_keys": "k1:Qm9vc3RlZC1yYW5kb20ta2V5LW1hdGVyaWFsLWZvci1wcm9kdWN0aW9u",
        "media_bucket": f"campus-crush-media-{env}",
        "media_region": "ap-south-1",
        "media_s3_endpoint_url": None,
        "media_access_key_id": None,
        "media_secret_access_key": None,
        "media_moderation_provider": "aws_rekognition",
        "media_moderation_region": "ap-south-1",
        # Live-looking payment credentials: a deployed environment refuses the
        # test-mode placeholders the settings ship with.
        "razorpay_key_id": "rzp_live_campusexampleid",
        "razorpay_key_secret": "Zm9yLXRlc3RpbmctZGVwbG95ZWQtY29uZmln",
        "razorpay_webhook_secret": "d2ViaG9vay1zZWNyZXQtZm9yLWRlcGxveWVk",
        # Our payment page, on its own host (the app opens it in the browser).
        "payment_page_url": "https://pay.example.com/",
        # A deployment reads cards with Amazon.
        "id_card_reader": "aws_rekognition",
    }


def make_settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "app_env": "test",
        "database_url": TEST_DATABASE_URL,
        "redis_url": TEST_REDIS_URL,
        "log_level": "WARNING",
        "log_format": "json",
        "cors_allowed_origins": TEST_ORIGIN,
        "auth_secret": TEST_AUTH_SECRET,
        "field_encryption_keys": TEST_FIELD_KEYS,
        "email_outbox_dir": TEST_EMAIL_OUTBOX,
        "media_bucket": TEST_MEDIA_BUCKET,
        "media_region": "us-east-1",
        "media_s3_endpoint_url": TEST_S3_ENDPOINT,
        "media_access_key_id": TEST_S3_ACCESS_KEY,
        "media_secret_access_key": TEST_S3_SECRET_KEY,
        # Tests drive processing and delivery themselves (MediaProcessor.drain,
        # OutboxDispatcher.drain) for determinism.
        "media_worker": "external",
        "outbox_worker": "external",
        "razorpay_simulate_local": False,
        # Tests use the deterministic Campus song catalogue unless a test
        # explicitly configures a mock Music Engine URL.
        "music_engine_url": None,
        # Tests read cards with the local stand-in (or a scripted reader), never
        # Amazon. Only where the settings allow it, so a test that asks for
        # another environment gets that environment's real rules.
        "id_card_reader": "local_dev"
        if str(overrides.get("app_env", "test")) in ("local", "test")
        else "aws_rekognition",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


@asynccontextmanager
async def running_app(
    settings: Settings | None = None, app: FastAPI | None = None
) -> AsyncIterator[tuple[FastAPI, httpx.AsyncClient]]:
    """Runs the app's lifespan (startup/shutdown) around an in-process HTTP client."""
    app = app or create_app(settings or make_settings())
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield app, client


@pytest.fixture
def settings() -> Settings:
    return make_settings()


@pytest.fixture
async def client(settings: Settings) -> AsyncIterator[httpx.AsyncClient]:
    async with running_app(settings) as (_app, http):
        yield http


@pytest.fixture(autouse=True)
def steady_rate_limit_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rate limits count in fixed windows (a minute, 15 minutes, an hour). A test
    that makes its tenth attempt a moment after a window turns over would see
    the count start again and fail at random, maybe once in a few hundred runs.
    So the limiter's clock stands still during each test, at half past the
    hour, which is inside one window of every size the app uses."""
    from types import SimpleNamespace

    from app.core import rate_limit

    now = time.time()
    steady = now - now % 3600 + 1800
    monkeypatch.setattr(rate_limit, "time", SimpleNamespace(time=lambda: steady))


@pytest.fixture(scope="session")
async def migrated_database() -> str:
    """Rebuilds the test database from migrations once per test session
    (downgrade to empty, then upgrade to head), so every run proves the
    schema can be recreated from migrations alone."""
    from tests.dbutil import run_alembic

    await run_alembic(TEST_DATABASE_URL, "downgrade", "base")
    await run_alembic(TEST_DATABASE_URL, "upgrade", "head")
    return TEST_DATABASE_URL


@pytest.fixture(scope="session")
async def media_bucket() -> str:
    """The test bucket in the docker compose object store, created once per
    session with the same CORS and lifecycle rules production gets."""
    from app.infra.storage import ObjectStorage

    settings = make_settings()
    await ObjectStorage(settings).configure_local_bucket(settings.cors_allowed_origins)
    return settings.media_bucket


@pytest.fixture
async def db_engine(migrated_database: str) -> AsyncIterator[AsyncEngine]:
    """An engine on the migrated test database; every table is emptied afterwards."""
    from tests.dbutil import truncate_all

    engine = create_async_engine(migrated_database)
    try:
        yield engine
    finally:
        await truncate_all(engine)
        await engine.dispose()


@pytest.fixture
async def db_session(db_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    async with async_sessionmaker(db_engine, expire_on_commit=False)() as session:
        yield session
