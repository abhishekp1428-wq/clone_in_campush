"""The processing worker: rejections, moderation, outages, retries, takeovers,
deletion mid-job, the sweep and the run loop."""

from __future__ import annotations

import asyncio
import subprocess
import tempfile
import uuid
from collections.abc import AsyncIterator, Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import JobStatus, MediaStatus
from app.db.models import MediaAsset, MediaProcessingJob
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.media import video
from app.modules.media.moderation import (
    ModerationLabel,
    ModerationUnavailableError,
    ModerationVerdict,
)
from app.modules.media.service import original_key, variant_key
from app.modules.media.worker import MAX_ATTEMPTS, STALE_AFTER, UNUSED_AFTER, MediaProcessor
from tests.auth.conftest import AuthHarness, open_harness
from tests.media.helpers import (
    asset_state,
    photo_bytes,
    post_to_store,
    processor,
    ready_photo,
    set_photos,
    upload,
)
from tests.profiles.conftest import verified_student


class FlakyStorage(ObjectStorage):
    """The real store, with switchable outages."""

    def __init__(self, real: ObjectStorage, harness: AuthHarness) -> None:
        super().__init__(harness.app.state.settings, client=real.client)
        self.fail_reads = False
        self.fail_writes = False

    async def read(self, key: str, max_bytes: int) -> bytes | None:
        if self.fail_reads:
            raise ObjectStorageError("read")
        return await super().read(key, max_bytes)

    async def write(self, key: str, data: bytes, content_type: str, cache_control: str) -> None:
        if self.fail_writes:
            raise ObjectStorageError("write")
        await super().write(key, data, content_type, cache_control)


class StubModeration:
    def __init__(self, verdict: ModerationVerdict | None = None) -> None:
        self.verdict = verdict
        self.seen = 0

    async def check(self, image: bytes) -> ModerationVerdict:
        self.seen += 1
        if self.verdict is None:
            raise ModerationUnavailableError
        return self.verdict


def worker(harness: AuthHarness) -> MediaProcessor:
    return processor(harness)


def store(harness: AuthHarness) -> ObjectStorage:
    real: ObjectStorage = harness.app.state.media_storage
    return real


async def row(harness: AuthHarness, asset_id: str) -> MediaAsset:
    harness.db.expire_all()
    found = await harness.db.get(MediaAsset, uuid.UUID(asset_id))
    assert found is not None
    return found


async def job_of(harness: AuthHarness, asset_id: str) -> MediaProcessingJob:
    harness.db.expire_all()
    job = await harness.db.scalar(
        select(MediaProcessingJob).where(MediaProcessingJob.media_asset_id == uuid.UUID(asset_id))
    )
    assert job is not None
    return job


async def make_due(harness: AuthHarness) -> None:
    await harness.db.execute(
        update(MediaProcessingJob)
        .where(MediaProcessingJob.status == JobStatus.QUEUED)
        .values(available_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await harness.db.commit()


async def exists(harness: AuthHarness, keys: Sequence[str]) -> list[bool]:
    return [await store(harness).head(key) is not None for key in keys]


@pytest.mark.parametrize(
    ("data", "content_type", "code"),
    [
        (b"<?php system($_GET['c']); ?>" + b"\x00" * 100, "image/jpeg", "unsupported_format"),
        (photo_bytes("PNG"), "image/jpeg", "content_mismatch"),
        (photo_bytes("JPEG")[:300], "image/jpeg", "unreadable"),
        (photo_bytes("JPEG", (100, 100)), "image/jpeg", "too_small"),
    ],
    ids=["script", "mismatch", "truncated", "tiny"],
)
async def test_unusable_uploads_are_rejected(
    auth: AuthHarness, data: bytes, content_type: str, code: str
) -> None:
    student = await verified_student(auth)
    asset = await upload(auth, data, content_type)
    await worker(auth).drain()
    state = await asset_state(auth, asset["id"])
    assert state == {
        "id": asset["id"],
        "status": "rejected",
        "failureCode": code,
        "retryable": False,
        "photo": None,
    }
    owner = uuid.UUID(student["user"]["id"])
    assert await exists(auth, [original_key(owner, uuid.UUID(asset["id"]))]) == [False]
    retry = await auth.client.post(f"/v1/media/{asset['id']}/retry")
    assert retry.status_code == 409
    rejected = await set_photos(auth, [asset["id"]])
    assert rejected.json()["code"] == "photo_not_ready"


async def test_moderation_refuses_a_photo(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    worker(auth).moderation = StubModeration(
        ModerationVerdict(
            approved=False,
            provider="stub",
            blocking=[ModerationLabel("Explicit Nudity", 97.123)],
            model_version="7.0",
        )
    )
    asset = await upload(auth)
    await worker(auth).drain()
    state = await asset_state(auth, asset["id"])
    assert (state["status"], state["failureCode"], state["photo"]) == (
        "rejected",
        "not_allowed",
        None,
    )
    stored = await row(auth, asset["id"])
    # Only the decision and label names are kept, never the image.
    assert stored.moderation == {
        "provider": "stub",
        "decision": "rejected",
        "labels": [{"name": "Explicit Nudity", "confidence": 97.1}],
        "modelVersion": "7.0",
    }
    assert stored.variants == {}
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    assert await exists(auth, [original_key(owner, asset_id), variant_key(asset_id, "large")]) == [
        False,
        False,
    ]


async def test_approved_photos_record_the_decision(auth: AuthHarness) -> None:
    await verified_student(auth)
    photo = await ready_photo(auth)
    stored = await row(auth, photo["id"])
    assert stored.moderation == {
        "provider": "local_dev",
        "decision": "approved",
        "labels": [],
        "modelVersion": None,
        # The live check's face is the local stand-in's, which every photo matches.
        "face": "match",
    }


async def test_outages_are_retried_then_fail_then_the_student_retries(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    flaky = FlakyStorage(store(auth), auth)
    flaky.fail_writes = True
    worker(auth).storage = flaky
    asset = await upload(auth)

    await worker(auth).drain()
    job = await job_of(auth, asset["id"])
    assert (job.status, job.attempts, job.last_error_code) == (
        JobStatus.QUEUED,
        1,
        "storage_unavailable",
    )
    assert job.available_at > datetime.now(UTC)  # backing off
    assert await worker(auth).drain() == 0  # not due yet
    assert (await asset_state(auth, asset["id"]))["status"] == "processing"

    for _ in range(MAX_ATTEMPTS - 1):
        await make_due(auth)
        await worker(auth).drain()
    state = await asset_state(auth, asset["id"])
    assert (state["status"], state["failureCode"], state["retryable"]) == (
        "failed",
        "processing_failed",
        True,
    )
    assert (await job_of(auth, asset["id"])).status is JobStatus.FAILED
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    assert await exists(auth, [original_key(owner, asset_id)]) == [True]  # kept for a retry

    flaky.fail_writes = False
    retried = await auth.client.post(f"/v1/media/{asset['id']}/retry")
    assert retried.status_code == 200
    assert retried.json()["status"] == "processing"
    await worker(auth).drain()
    assert (await asset_state(auth, asset["id"]))["status"] == "ready"
    assert (await job_of(auth, asset["id"])).status is JobStatus.DONE


async def test_a_moderation_outage_is_retried(auth: AuthHarness) -> None:
    await verified_student(auth)
    worker(auth).moderation = StubModeration(None)
    asset = await upload(auth)
    await worker(auth).drain()
    job = await job_of(auth, asset["id"])
    assert (job.status, job.last_error_code) == (JobStatus.QUEUED, "moderation_unavailable")

    worker(auth).moderation = StubModeration(ModerationVerdict(approved=True, provider="stub"))
    await make_due(auth)
    await worker(auth).drain()
    assert (await asset_state(auth, asset["id"]))["status"] == "ready"


async def test_retrying_needs_the_original(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    flaky = FlakyStorage(store(auth), auth)
    flaky.fail_reads = True
    worker(auth).storage = flaky
    asset = await upload(auth)
    for _ in range(MAX_ATTEMPTS):
        await make_due(auth)
        await worker(auth).drain()
    assert (await asset_state(auth, asset["id"]))["status"] == "failed"
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    await store(auth).delete([original_key(owner, asset_id)])  # the lifecycle rule's day passed

    retry = await auth.client.post(f"/v1/media/{asset['id']}/retry")
    assert retry.status_code == 409
    assert retry.json()["code"] == "upload_again"
    worker(auth).storage = store(auth)  # the store is back
    ready = await ready_photo(auth)
    assert (await auth.client.post(f"/v1/media/{ready['id']}/retry")).status_code == 409


async def test_a_stalled_job_is_taken_over(auth: AuthHarness) -> None:
    await verified_student(auth)
    asset = await upload(auth)
    first = worker(auth)
    claimed = await first._claim()
    assert claimed is not None
    # The first worker dies; after STALE_AFTER another one takes the job.
    await auth.db.execute(
        update(MediaProcessingJob)
        .where(MediaProcessingJob.id == claimed.id)
        .values(locked_at=datetime.now(UTC) - STALE_AFTER - timedelta(seconds=1))
    )
    await auth.db.commit()
    second = MediaProcessor(
        first.database, first.storage, first.moderation, auth.app.state.settings
    )
    assert await second.drain() == 1
    assert (await asset_state(auth, asset["id"]))["status"] == "ready"
    # If the first worker comes back, its result no longer counts.
    assert await first._process(claimed) == "skipped"


async def test_a_job_that_keeps_dying_stops_being_tried(auth: AuthHarness) -> None:
    await verified_student(auth)
    asset = await upload(auth)
    await auth.db.execute(
        update(MediaProcessingJob)
        .where(MediaProcessingJob.media_asset_id == uuid.UUID(asset["id"]))
        .values(
            status=JobStatus.RUNNING,
            attempts=MAX_ATTEMPTS,
            locked_by="dead-worker",
            locked_at=datetime.now(UTC) - STALE_AFTER - timedelta(seconds=1),
        )
    )
    await auth.db.commit()
    await worker(auth).drain()
    state = await asset_state(auth, asset["id"])
    assert (state["status"], state["retryable"]) == ("failed", True)
    assert (await job_of(auth, asset["id"])).last_error_code == "worker_interrupted"


async def test_a_photo_deleted_while_processing(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    asset = await upload(auth)
    harness = auth

    class DeleteDuringCheck(StubModeration):
        async def check(self, image: bytes) -> ModerationVerdict:
            deleted = await harness.client.delete(f"/v1/media/{asset['id']}")
            assert deleted.status_code == 204
            return ModerationVerdict(approved=True, provider="stub")

    worker(auth).moderation = DeleteDuringCheck()
    await worker(auth).drain()
    stored = await row(auth, asset["id"])
    assert stored.status is MediaStatus.DELETED
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    keys = [original_key(owner, asset_id), *(variant_key(asset_id, v) for v in ("large", "small"))]
    assert await exists(auth, keys) == [False, False, False]
    assert (await auth.client.get(f"/v1/media/{asset['id']}")).status_code == 404


async def test_the_sweep(auth: AuthHarness) -> None:
    await verified_student(auth)
    kept = await ready_photo(auth)
    assert (await set_photos(auth, [kept["id"]])).status_code == 200
    unused = await ready_photo(auth)
    fresh_unused = await ready_photo(auth)
    abandoned = (
        await auth.client.post("/v1/media/uploads", json={"contentType": "image/png", "bytes": 9})
    ).json()["asset"]
    long_ago = datetime.now(UTC) - UNUSED_AFTER - timedelta(hours=1)
    await auth.db.execute(
        update(MediaAsset)
        .where(MediaAsset.id.in_([uuid.UUID(kept["id"]), uuid.UUID(unused["id"])]))
        .values(updated_at=long_ago)
    )
    await auth.db.execute(
        update(MediaAsset)
        .where(MediaAsset.id == uuid.UUID(abandoned["id"]))
        .values(upload_expires_at=long_ago)
    )
    await auth.db.commit()
    unused_url = unused["photo"]["url"]

    await worker(auth).sweep()

    assert (await asset_state(auth, kept["id"]))["status"] == "ready"  # on the profile
    assert (await asset_state(auth, fresh_unused["id"]))["status"] == "ready"  # still recent
    for gone in (unused, abandoned):
        assert (await auth.client.get(f"/v1/media/{gone['id']}")).status_code == 404
        stored = await row(auth, gone["id"])
        assert stored.status is MediaStatus.DELETED
        assert stored.purged_at is not None
    async with httpx.AsyncClient() as browser:
        assert (await browser.get(unused_url)).status_code == 404


async def test_the_sweep_purges_what_a_failed_delete_left(auth: AuthHarness) -> None:
    await verified_student(auth)
    photos = [(await ready_photo(auth))["id"] for _ in range(3)]
    assert (await set_photos(auth, photos)).status_code == 200

    class DeleteFails(ObjectStorage):
        async def delete(self, keys: Sequence[str]) -> None:
            raise ObjectStorageError("delete")

    real = store(auth)
    auth.app.state.media_storage = DeleteFails(auth.app.state.settings, client=real.client)
    assert (await set_photos(auth, photos[:2])).status_code == 200
    auth.app.state.media_storage = real
    removed = await row(auth, photos[2])
    assert (removed.status, removed.purged_at) == (MediaStatus.DELETED, None)
    keys = list(removed.variants.values())
    assert await exists(auth, keys) == [True, True]

    await worker(auth).sweep()
    assert (await row(auth, photos[2])).purged_at is not None
    assert await exists(auth, keys) == [False, False]


async def test_the_run_loop_picks_up_new_work_and_stops(auth: AuthHarness) -> None:
    await verified_student(auth)
    loop_worker = worker(auth)
    running = asyncio.create_task(loop_worker.run())
    try:
        asset = await upload(auth)
        loop_worker.notify()
        for _ in range(100):
            if (await asset_state(auth, asset["id"]))["status"] == "ready":
                break
            await asyncio.sleep(0.05)
        assert (await asset_state(auth, asset["id"]))["status"] == "ready"
    finally:
        loop_worker.stop()
        await asyncio.wait_for(running, 10)


needs_ffmpeg = pytest.mark.skipif(
    not video.available(), reason="ffmpeg and ffprobe are not on this machine"
)


@pytest.fixture
async def video_auth(db_engine: AsyncEngine, media_bucket: str) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine, media_video_enabled=True):
        yield harness


def _clip(seconds: int = 2) -> bytes:
    """A real H.264 file, because the worker runs real ffprobe over it."""
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "clip.mp4"
        args = [
            "ffmpeg", "-nostdin", "-v", "error", "-y",
            "-f", "lavfi", "-i", f"testsrc=size=640x480:rate=15:duration={seconds}",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(out),
        ]  # fmt: skip
        subprocess.run(args, check=True, capture_output=True)  # noqa: S603
        return out.read_bytes()


async def _upload_clip(harness: AuthHarness, data: bytes) -> dict[str, Any]:
    authorised = await harness.client.post(
        "/v1/media/uploads",
        json={"contentType": "video/mp4", "bytes": len(data), "purpose": "campus_post"},
    )
    assert authorised.status_code == 201, authorised.text
    body: dict[str, Any] = authorised.json()
    stored = await post_to_store(body["upload"], data, "video/mp4")
    assert stored.status_code == 204, stored.text
    completed = await harness.client.post(f"/v1/media/{body['asset']['id']}/complete")
    assert completed.status_code == 200, completed.text
    asset: dict[str, Any] = completed.json()
    return asset


@needs_ffmpeg
async def test_a_video_is_re_encoded_and_kept_with_its_poster(video_auth: AuthHarness) -> None:
    """What the phone sent is never what is served: the original is thrown away
    and a capped re-encode and a poster frame are kept in its place."""
    student = await verified_student(video_auth)
    asset = await _upload_clip(video_auth, _clip())
    await worker(video_auth).drain()

    stored = await row(video_auth, asset["id"])
    assert stored.status is MediaStatus.READY
    assert set(stored.variants) == {"video", "poster"}
    assert stored.duration_ms is not None
    assert 1500 <= stored.duration_ms <= 2500
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    assert await exists(
        video_auth,
        [
            variant_key(asset_id, "video", ".mp4"),
            variant_key(asset_id, "poster"),
            original_key(owner, asset_id),
        ],
    ) == [True, True, False]


@needs_ffmpeg
async def test_a_refused_video_leaves_nothing_behind(video_auth: AuthHarness) -> None:
    """The same rule the photo path follows: nothing a moderator refuses is ever
    written. Writing first and rejecting after leaves the file in the store."""
    student = await verified_student(video_auth)
    worker(video_auth).moderation = StubModeration(
        ModerationVerdict(
            approved=False,
            provider="stub",
            blocking=[ModerationLabel("Explicit Nudity", 99.0)],
            model_version="7.0",
        )
    )
    asset = await _upload_clip(video_auth, _clip())
    await worker(video_auth).drain()

    state = await asset_state(video_auth, asset["id"])
    assert (state["status"], state["failureCode"]) == ("rejected", "not_allowed")
    stored = await row(video_auth, asset["id"])
    assert stored.variants == {}
    owner, asset_id = uuid.UUID(student["user"]["id"]), uuid.UUID(asset["id"])
    assert await exists(
        video_auth,
        [
            variant_key(asset_id, "video", ".mp4"),
            variant_key(asset_id, "poster"),
            original_key(owner, asset_id),
        ],
    ) == [False, False, False]


@needs_ffmpeg
async def test_a_video_too_long_is_refused_by_the_worker(video_auth: AuthHarness) -> None:
    await verified_student(video_auth)
    asset = await _upload_clip(video_auth, _clip(video.MAX_SECONDS + 10))
    await worker(video_auth).drain()
    state = await asset_state(video_auth, asset["id"])
    assert (state["status"], state["failureCode"]) == ("rejected", "video_too_long")
