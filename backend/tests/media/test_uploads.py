"""Uploading photos: authorisation, the store's policy, completion, ownership."""

from __future__ import annotations

import asyncio
import io
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from PIL import Image
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import MediaStatus
from app.db.models import MediaAsset, MediaProcessingJob
from app.infra.storage import ObjectStorage
from app.modules.media.service import original_key
from tests.auth.conftest import AuthHarness, open_harness
from tests.media.helpers import (
    asset_state,
    authorize,
    photo_bytes,
    post_to_store,
    processor,
    ready_photo,
    set_photos,
    upload,
)
from tests.profiles.conftest import new_email, verified_student

MB = 1024 * 1024


def storage(harness: AuthHarness) -> ObjectStorage:
    store: ObjectStorage = harness.app.state.media_storage
    return store


async def asset_row(harness: AuthHarness, asset_id: str) -> MediaAsset:
    harness.db.expire_all()
    row = await harness.db.get(MediaAsset, uuid.UUID(asset_id))
    assert row is not None
    return row


async def test_uploading_needs_a_verified_student(auth: AuthHarness) -> None:
    assert (await authorize(auth, 1000)).status_code == 401
    await auth.sign_in(new_email())  # signed in, but no live check yet
    response = await authorize(auth, 1000)
    assert response.status_code == 403
    assert response.json()["code"] == "human_verification_required"


async def test_uploading_needs_the_apps_origin(auth: AuthHarness) -> None:
    await verified_student(auth)
    del auth.client.headers["Origin"]
    assert (await authorize(auth, 1000)).status_code == 403


async def test_a_photo_goes_from_upload_to_ready(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    data = photo_bytes("JPEG", (900, 1200))
    authorised = await authorize(auth, len(data))
    assert authorised.status_code == 201
    body = authorised.json()
    asset = body["asset"]
    assert asset == {
        "id": asset["id"],
        "status": "pending_upload",
        "failureCode": None,
        "retryable": False,
        "photo": None,
    }
    form = body["upload"]
    user_id = student["user"]["id"]
    # The key is the server's: this student's folder, this asset, never a client value.
    assert form["fields"]["key"] == f"uploads/{user_id}/{asset['id']}/original"
    assert form["fields"]["Content-Type"] == "image/jpeg"
    assert datetime.fromisoformat(form["expiresAt"]) <= datetime.now(UTC) + timedelta(minutes=10)

    assert (await post_to_store(form, data)).status_code == 204
    completed = await auth.client.post(f"/v1/media/{asset['id']}/complete")
    assert completed.status_code == 200
    assert completed.json()["status"] == "processing"

    assert await processor(auth).drain() == 1
    ready = await asset_state(auth, asset["id"])
    assert ready["status"] == "ready"
    photo = ready["photo"]
    assert (photo["width"], photo["height"]) == (900, 1200)
    async with httpx.AsyncClient() as browser:
        large = await browser.get(photo["url"])
        small = await browser.get(photo["thumbnailUrl"])
    assert large.status_code == small.status_code == 200
    assert large.headers["content-type"] == "image/jpeg"
    assert "immutable" in large.headers["cache-control"]
    assert Image.open(io.BytesIO(small.content)).size == (240, 320)
    # The original is gone once processed.
    assert (
        await storage(auth).head(original_key(uuid.UUID(user_id), uuid.UUID(asset["id"]))) is None
    )


async def test_the_size_limit(auth: AuthHarness) -> None:
    await verified_student(auth)
    too_big = await authorize(auth, 25 * MB + 1)
    assert too_big.status_code == 422
    assert too_big.json()["code"] == "photo_too_large"
    assert (await authorize(auth, 25 * MB)).status_code == 201
    assert (await authorize(auth, 0)).status_code == 422


async def test_only_jpeg_png_and_webp(auth: AuthHarness) -> None:
    await verified_student(auth)
    for content_type in ("image/png", "image/webp", "image/jpeg"):
        assert (await authorize(auth, 1000, content_type)).status_code == 201
    for content_type in ("image/gif", "image/heic", "image/svg+xml", "text/html", ""):
        assert (await authorize(auth, 1000, content_type)).status_code == 422, content_type


async def test_the_store_holds_the_browser_to_the_authorisation(auth: AuthHarness) -> None:
    await verified_student(auth)
    data = photo_bytes()
    form = (await authorize(auth, len(data))).json()["upload"]
    # A different size, type or key is refused by the store itself.
    assert (await post_to_store(form, data + b"\x00")).status_code == 400
    assert (await post_to_store(form, data[:-1])).status_code == 400
    tampered = {**form, "fields": {**form["fields"], "Content-Type": "text/html"}}
    assert (await post_to_store(tampered, data, "text/html")).status_code == 400
    elsewhere = {**form, "fields": {**form["fields"], "key": "media/someone-else/photo.jpg"}}
    assert (await post_to_store(elsewhere, data)).status_code == 400
    unsigned = {**form, "fields": {**form["fields"], "x-amz-signature": "0" * 64}}
    assert (await post_to_store(unsigned, data)).status_code == 403


async def test_an_expired_upload_form_is_refused_by_the_store(auth: AuthHarness) -> None:
    """The upload form stops working once its policy expires.

    Amazon S3 enforces the policy's expiry and answers 403. RustFS, the
    S3-compatible store the docker compose file runs locally, accepts the
    upload instead (204): it does not check `x-amz-date` against the policy.
    That is a difference in the store, not in the application, so against the
    local store this records the gap rather than reporting a passing check that
    production alone actually performs. MW-STORE-EXPIRY tracks verifying it
    against the real bucket.
    """
    await verified_student(auth)
    data = photo_bytes()
    post = await storage(auth).presigned_post(
        f"uploads/{uuid.uuid4()}/{uuid.uuid4()}/original", "image/jpeg", len(data), 1
    )
    await asyncio.sleep(2)
    stored = await post_to_store({"url": post.url, "fields": post.fields}, data)
    if auth.app.state.settings.media_s3_endpoint_url is not None:
        pytest.skip(
            "the local RustFS store does not enforce presigned POST expiry "
            f"(answered {stored.status_code}); verify on Amazon S3"
        )
    assert stored.status_code == 403


async def test_completing_before_the_file_arrives(auth: AuthHarness) -> None:
    await verified_student(auth)
    asset = (await authorize(auth, 1000)).json()["asset"]
    response = await auth.client.post(f"/v1/media/{asset['id']}/complete")
    assert response.status_code == 409
    assert response.json()["code"] == "upload_not_received"
    assert (await asset_state(auth, asset["id"]))["status"] == "pending_upload"


async def test_completing_after_the_upload_window(auth: AuthHarness) -> None:
    await verified_student(auth)
    asset = (await authorize(auth, 1000)).json()["asset"]
    await auth.db.execute(
        update(MediaAsset)
        .where(MediaAsset.id == uuid.UUID(asset["id"]))
        .values(upload_expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    response = await auth.client.post(f"/v1/media/{asset['id']}/complete")
    assert response.status_code == 409
    assert response.json()["code"] == "upload_expired"
    assert (await auth.client.get(f"/v1/media/{asset['id']}")).status_code == 404


async def test_completing_twice_queues_one_job(auth: AuthHarness) -> None:
    await verified_student(auth)
    asset = await upload(auth)
    again = await auth.client.post(f"/v1/media/{asset['id']}/complete")
    assert again.status_code == 200
    assert again.json()["status"] == "processing"
    jobs = await auth.db.scalar(
        select(func.count())
        .select_from(MediaProcessingJob)
        .where(MediaProcessingJob.media_asset_id == uuid.UUID(asset["id"]))
    )
    assert jobs == 1


async def test_a_file_of_another_size_is_caught_on_completion(auth: AuthHarness) -> None:
    """Defence in depth: even if a store ignored the size condition."""
    student = await verified_student(auth)
    asset = (await authorize(auth, 1000)).json()["asset"]
    key = original_key(uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"]))
    await storage(auth).write(key, photo_bytes(), "image/jpeg", "no-store")
    response = await auth.client.post(f"/v1/media/{asset['id']}/complete")
    assert response.status_code == 422
    assert response.json()["code"] == "upload_size_mismatch"
    state = await asset_state(auth, asset["id"])
    assert (state["status"], state["failureCode"]) == ("rejected", "size_mismatch")
    assert await storage(auth).head(key) is None


async def test_another_students_media_does_not_exist_for_you(auth: AuthHarness) -> None:
    await verified_student(auth)
    owners_photo = (await ready_photo(auth))["id"]
    owners_pending = (await authorize(auth, 1000)).json()["asset"]["id"]
    auth.client.cookies.clear()
    await verified_student(auth)

    for asset_id in (owners_photo, owners_pending):
        assert (await auth.client.get(f"/v1/media/{asset_id}")).status_code == 404
        assert (await auth.client.post(f"/v1/media/{asset_id}/complete")).status_code == 404
        assert (await auth.client.post(f"/v1/media/{asset_id}/retry")).status_code == 404
        assert (await auth.client.delete(f"/v1/media/{asset_id}")).status_code == 404
    taken = await set_photos(auth, [owners_photo])
    assert taken.status_code == 422
    assert taken.json()["code"] == "photo_not_found"
    assert (await auth.client.get(f"/v1/media/{uuid.uuid4()}")).status_code == 404
    assert (await auth.client.get("/v1/media/not-a-uuid")).status_code == 422
    # The owner's photo is untouched.
    row = await asset_row(auth, owners_photo)
    assert row.status is MediaStatus.READY


async def test_uploads_are_rate_limited(db_engine: AsyncEngine, media_bucket: str) -> None:
    async for harness in open_harness(db_engine, media_upload_daily_limit=2):
        await verified_student(harness)
        assert (await authorize(harness, 1000)).status_code == 201
        assert (await authorize(harness, 1000)).status_code == 201
        limited = await authorize(harness, 1000)
        assert limited.status_code == 429
        assert int(limited.headers["Retry-After"]) > 0


async def test_unfinished_uploads_are_capped(auth: AuthHarness) -> None:
    await verified_student(auth)
    for _ in range(12):
        assert (await authorize(auth, 1000)).status_code == 201
    capped = await authorize(auth, 1000)
    assert capped.status_code == 429
    assert capped.json()["code"] == "too_many_pending_uploads"
