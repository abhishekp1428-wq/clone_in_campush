"""Fixtures for authentication tests.

Most tests capture outgoing email in memory (fast, deterministic). The Mailpit
tests in ``test_email_transport.py`` exercise the real SMTP path end to end.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.infra.email import EmailDeliveryError, OutgoingEmail
from tests.conftest import TEST_ORIGIN, TEST_REDIS_URL, make_settings, running_app
from tests.db.factories import make_college

# Every auth test signs in with @example.edu addresses: a Google Workspace college.
TEST_COLLEGE_DOMAIN = "example.edu"

_CODE_IN_SUBJECT = re.compile(r"^(\d{6}) is your Campus Crush code$")


@dataclass
class CapturingSender:
    """Test double for ``EmailSender``: keeps messages instead of sending them."""

    sent: list[OutgoingEmail] = field(default_factory=list)
    fail: bool = False

    async def send(self, message: OutgoingEmail) -> None:
        if self.fail:
            raise EmailDeliveryError
        self.sent.append(message)

    def last_code(self, to: str) -> str:
        for message in reversed(self.sent):
            if message.to == to:
                match = _CODE_IN_SUBJECT.match(message.subject)
                assert match, message.subject
                return match.group(1)
        raise AssertionError(f"no code sent to {to}")


@dataclass
class AuthHarness:
    app: FastAPI
    client: httpx.AsyncClient
    mail: CapturingSender
    db: AsyncSession

    async def start(self, email: str) -> dict[str, Any]:
        response = await self.client.post("/v1/auth/email/start", json={"email": email})
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    async def sign_in(self, email: str) -> dict[str, Any]:
        challenge = await self.start(email)
        response = await self.client.post(
            "/v1/auth/email/verify",
            json={"challengeId": challenge["challengeId"], "code": self.mail.last_code(email)},
        )
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body


async def flush_test_redis() -> None:
    client = Redis.from_url(TEST_REDIS_URL)
    try:
        await client.flushdb()
    finally:
        await client.aclose()


async def open_harness(
    db_engine: AsyncEngine, **settings_overrides: Any
) -> AsyncIterator[AuthHarness]:
    await flush_test_redis()
    settings = make_settings(**settings_overrides)
    mail = CapturingSender()
    async with running_app(settings) as (app, client):
        app.state.otp_service.sender = mail
        client.headers["Origin"] = TEST_ORIGIN
        async with async_sessionmaker(db_engine, expire_on_commit=False)() as db:
            await make_college(db, TEST_COLLEGE_DOMAIN, slug="test-college")
            yield AuthHarness(app=app, client=client, mail=mail, db=db)


@pytest.fixture
async def auth(db_engine: AsyncEngine, media_bucket: str) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine):
        yield harness
