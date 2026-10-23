"""Campus tests: students on one campus posting real processed photos."""

from __future__ import annotations

from typing import Any

import httpx

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.discovery.conftest import Student, act_as, make_student, other_campus_student
from tests.media.helpers import asset_state, photo_bytes, post_to_store, processor

__all__ = ["Student", "act_as", "make_student", "other_campus_student"]


async def campus_photo(harness: AuthHarness, purpose: str = "campus_post") -> str:
    """Uploads and processes one photo for a post; returns its asset id."""
    data = photo_bytes(color=(40, 120, 200))
    authorised = await harness.client.post(
        "/v1/media/uploads",
        json={"contentType": "image/jpeg", "bytes": len(data), "purpose": purpose},
    )
    assert authorised.status_code == 201, authorised.text
    body: dict[str, Any] = authorised.json()
    stored = await post_to_store(body["upload"], data)
    assert stored.status_code == 204, stored.text
    asset_id: str = body["asset"]["id"]
    completed = await harness.client.post(f"/v1/media/{asset_id}/complete")
    assert completed.status_code == 200, completed.text
    await processor(harness).drain()
    assert (await asset_state(harness, asset_id))["status"] == "ready"
    return asset_id


async def post_photo(
    harness: AuthHarness, caption: str = "Golden hour at the canteen"
) -> dict[str, Any]:
    asset_id = await campus_photo(harness)
    response = await harness.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": caption}
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def feed(harness: AuthHarness, **params: Any) -> dict[str, Any]:
    response = await harness.client.get("/v1/campus/feed", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def feed_ids(harness: AuthHarness) -> list[str]:
    return [post["id"] for post in (await feed(harness))["posts"]]


async def report_post(harness: AuthHarness, post_id: str) -> httpx.Response:
    return await harness.client.post(
        "/v1/reports",
        json={"subjectType": "post", "subjectId": post_id, "reason": "inappropriate"},
    )
