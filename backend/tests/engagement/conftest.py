"""Engagement tests: real students made through the API, switching between them."""

from __future__ import annotations

from typing import Any

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)


async def my_invite(harness: AuthHarness) -> dict[str, Any]:
    response = await harness.client.get("/v1/me/invite")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def redeem(harness: AuthHarness, code: str) -> Any:
    return await harness.client.post("/v1/me/invite/redeem", json={"code": code})


async def bonus_of(harness: AuthHarness) -> int:
    response = await harness.client.get("/v1/me/like-quota")
    assert response.status_code == 200, response.text
    return int(response.json()["bonus"])
