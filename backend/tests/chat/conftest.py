"""Chat tests: two real students in a Duo, each with their own client."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.duos.conftest import Member


@asynccontextmanager
async def client_of(harness: AuthHarness, member: Member) -> AsyncIterator[httpx.AsyncClient]:
    """The member's own browser: a client with their cookies on the running app."""
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=harness.app),
        base_url=str(harness.client.base_url),
        headers=dict(harness.client.headers),
        cookies=httpx.Cookies(member.student.cookies),
    ) as client:
        yield client


async def send(
    client: httpx.AsyncClient, duo_id: str, text: str, client_id: str | None = None
) -> httpx.Response:
    return await client.post(
        f"/v1/duos/{duo_id}/messages",
        json={"clientMessageId": client_id or uuid.uuid4().hex, "text": text},
    )


async def sent(client: httpx.AsyncClient, duo_id: str, text: str) -> dict[str, Any]:
    response = await send(client, duo_id, text)
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def page(client: httpx.AsyncClient, duo_id: str, **params: Any) -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}/messages", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def texts(client: httpx.AsyncClient, duo_id: str) -> list[str]:
    return [message["text"] for message in (await page(client, duo_id))["items"]]
