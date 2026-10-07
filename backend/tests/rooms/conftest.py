"""Room tests: two real students in a Duo, each with their own client."""

from __future__ import annotations

from typing import Any

import httpx

from tests.auth.conftest import (
    auth,  # noqa: F401 (re-exported pytest fixture)
)


async def rooms_of(client: httpx.AsyncClient, duo_id: str) -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}/rooms")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def invite(
    client: httpx.AsyncClient, duo_id: str, room: str, activity: str | None = None
) -> httpx.Response:
    return await client.post(
        f"/v1/duos/{duo_id}/invitations", json={"room": room, "activity": activity}
    )


async def command(
    client: httpx.AsyncClient, duo_id: str, media: str, action: str, **fields: Any
) -> httpx.Response:
    return await client.post(
        f"/v1/duos/{duo_id}/media/{media}/commands", json={"action": action, **fields}
    )


async def commanded(
    client: httpx.AsyncClient, duo_id: str, media: str, action: str, **fields: Any
) -> dict[str, Any]:
    response = await command(client, duo_id, media, action, **fields)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body
