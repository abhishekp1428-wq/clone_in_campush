"""Photo helpers for tests: real images, and the app's upload flow end to end
(authorise → POST to the docker compose store → complete → process)."""

from __future__ import annotations

import io
from typing import Any

import httpx
from PIL import Image

from app.modules.media.worker import MediaProcessor
from tests.auth.conftest import AuthHarness

_CACHE: dict[tuple[Any, ...], bytes] = {}
# One client for the whole run: building one costs ~0.5 s on Windows (SSL context).
_STORE: list[httpx.AsyncClient] = []


def photo_bytes(
    fmt: str = "JPEG",
    size: tuple[int, int] = (480, 640),
    color: int | tuple[int, ...] = (200, 80, 90),
    mode: str = "RGB",
    **save: Any,
) -> bytes:
    """A real encoded image (cached: most tests use the same few)."""
    key = (fmt, size, color, mode, tuple(sorted((k, repr(v)) for k, v in save.items())))
    if key not in _CACHE:
        out = io.BytesIO()
        Image.new(mode, size, color).save(out, fmt, **save)
        _CACHE[key] = out.getvalue()
    return _CACHE[key]


def processor(harness: AuthHarness) -> MediaProcessor:
    worker: MediaProcessor = harness.app.state.media_processor
    return worker


async def authorize(
    harness: AuthHarness, size: int, content_type: str = "image/jpeg"
) -> httpx.Response:
    return await harness.client.post(
        "/v1/media/uploads", json={"contentType": content_type, "bytes": size}
    )


async def post_to_store(
    upload: dict[str, Any], data: bytes, content_type: str = "image/jpeg"
) -> httpx.Response:
    """What the browser does with the upload form: a multipart POST straight to
    the store, with the file as the last field."""
    if not _STORE:
        _STORE.append(httpx.AsyncClient(timeout=10))
    return await _STORE[0].post(
        upload["url"], data=upload["fields"], files={"file": ("photo", data, content_type)}
    )


async def upload(
    harness: AuthHarness, data: bytes | None = None, content_type: str = "image/jpeg"
) -> dict[str, Any]:
    """Authorises and uploads one photo, then completes it (not yet processed)."""
    data = data if data is not None else photo_bytes()
    authorised = await authorize(harness, len(data), content_type)
    assert authorised.status_code == 201, authorised.text
    body: dict[str, Any] = authorised.json()
    stored = await post_to_store(body["upload"], data, content_type)
    assert stored.status_code == 204, stored.text
    completed = await harness.client.post(f"/v1/media/{body['asset']['id']}/complete")
    assert completed.status_code == 200, completed.text
    asset: dict[str, Any] = completed.json()
    return asset


async def asset_state(harness: AuthHarness, asset_id: str) -> dict[str, Any]:
    response = await harness.client.get(f"/v1/media/{asset_id}")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def ready_photo(
    harness: AuthHarness, data: bytes | None = None, content_type: str = "image/jpeg"
) -> dict[str, Any]:
    """Uploads and processes one photo; returns its (ready) state."""
    asset = await upload(harness, data, content_type)
    await processor(harness).drain()
    state = await asset_state(harness, asset["id"])
    assert state["status"] == "ready", state
    return state


async def set_photos(harness: AuthHarness, ids: list[str]) -> httpx.Response:
    return await harness.client.put("/v1/profile/me/photos", json={"assetIds": ids})


async def profile_photo_ids(harness: AuthHarness) -> list[str]:
    response = await harness.client.get("/v1/profile/me/photos")
    assert response.status_code == 200, response.text
    return [photo["id"] for photo in response.json()["photos"]]


async def ensure_profile_photos(harness: AuthHarness, count: int) -> list[str]:
    """Makes sure the signed-in student's profile has at least ``count`` photos.
    Does nothing for a student who may not have photos (the caller's next
    request then reports why)."""
    listed = await harness.client.get("/v1/profile/me/photos")
    if listed.status_code != 200:
        return []
    ids = [photo["id"] for photo in listed.json()["photos"]]
    if len(ids) >= count:
        return ids
    while len(ids) < count:
        ids.append((await ready_photo(harness))["id"])
    response = await set_photos(harness, ids)
    assert response.status_code == 200, response.text
    return ids
