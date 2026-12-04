"""Photo processing worker.

Jobs live in PostgreSQL (``media_processing_jobs``) and are claimed with
``FOR UPDATE SKIP LOCKED``, so any number of workers can run side by side
without two taking the same job. Each job:

1. reads the uploaded original from the store (bounded to the upload limit);
2. checks and re-encodes it (``images.process``: signature, decoders, pixel
   budget, EXIF orientation, metadata stripped, "large" and "small" JPEGs);
3. asks the moderation provider about the large variant;
4. for a profile photo, compares its faces with the student's live check
   (``app.modules.faces``): faces where none is the student refuse it
   (``not_you``), and the answer is kept with the moderation record;
5. writes the variants, marks the photo ready, and deletes the original.

A photo that isn't usable is **rejected** with a reason and its original is
deleted. A problem on our side (store or moderation unreachable) is retried
with backoff; after ``MAX_ATTEMPTS`` the photo is **failed**, which the student
can retry (the original is kept for a day). A worker that dies mid-job leaves
the job "running"; after ``STALE_AFTER`` another worker takes it over.

The same loop also sweeps: uploads never completed, photos never put on a
profile (after a day), and deleted photos whose objects are still stored.

It runs inside the API (``MEDIA_WORKER=embedded``) or as its own service
(``python -m app.worker``, ``MEDIA_WORKER=external`` on the API).
"""

from __future__ import annotations

import asyncio
import os
import socket
import tempfile
import time
import uuid
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import Enum
from pathlib import Path
from typing import Any

from sqlalchemy import and_, exists, or_, select, update

from app.core.config import Settings
from app.core.crypto import FieldCipher
from app.core.logging import get_logger
from app.db.database import Database
from app.db.enums import JobStatus, MediaPurpose, MediaStatus
from app.db.models import (
    CampusPost,
    FaceReference,
    IdCardCheck,
    MediaAsset,
    MediaProcessingJob,
    ProfilePhoto,
)
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.faces.matcher import FaceMatcher, Verdict, build_face_matcher, unseal
from app.modules.faces.references import FACE_PURPOSE
from app.modules.media import images, video
from app.modules.media.moderation import (
    ModerationProvider,
    ModerationUnavailableError,
    ModerationVerdict,
)
from app.modules.media.service import (
    VARIANT_CACHE_CONTROL,
    VARIANT_CONTENT_TYPE,
    purge,
    variant_key,
)

log = get_logger(__name__)

MAX_ATTEMPTS = 4
BACKOFF_SECONDS = (10, 60, 300)
STALE_AFTER = timedelta(minutes=10)
UNUSED_AFTER = timedelta(hours=24)
UPLOAD_GRACE = timedelta(hours=1)
SWEEP_EVERY_SECONDS = 300.0
POLL_SECONDS = 2.0
SWEEP_BATCH = 100


@dataclass(frozen=True)
class ClaimedJob:
    id: uuid.UUID
    asset_id: uuid.UUID
    attempts: int


class Settled(Enum):
    DONE = "done"
    LOST_JOB = "lost_job"  # another worker took the job over
    ASSET_GONE = "asset_gone"  # the student deleted the photo meanwhile


@dataclass(frozen=True)
class Made:
    """What processing produced, whichever kind of media it was."""

    keys: dict[str, str]
    width: int | None
    height: int | None
    duration_ms: int | None
    verdict: ModerationVerdict | None
    # For a profile photo: whether it shows the student (``faces.Verdict``).
    face: str | None = None


def _record_of(verdict: ModerationVerdict | None, face: str | None) -> dict[str, object] | None:
    """What is kept about the checks: the moderation decision, and for a profile
    photo whether it shows the student."""
    record: dict[str, object] = verdict.record() if verdict is not None else {}
    if face is not None:
        record["face"] = face
    return record or None


def check_video_support(settings: Settings) -> None:
    """Refuses a machine that is configured for video but cannot do video.

    Called where transcoding will actually happen — the worker process, or the
    API when it is also the worker. Not in the constructor: the API builds a
    processor whether or not it runs one, and with ``MEDIA_WORKER=external``
    ffmpeg belongs on the worker's machine and nowhere else.

    Without this, the configuration fails much later and much worse: students
    are offered video (the client config says so), and every upload sits in a
    retry loop until it gives up.
    """
    if settings.media_video_enabled and not video.available():
        raise RuntimeError(
            "MEDIA_VIDEO_ENABLED is on but ffmpeg and ffprobe are not on this machine. "
            "Install both, or set MEDIA_VIDEO_ENABLED=false."
        )


class MediaProcessor:
    def __init__(
        self,
        database: Database,
        storage: ObjectStorage,
        moderation: ModerationProvider,
        settings: Settings,
        faces: FaceMatcher | None = None,
    ) -> None:
        self.database = database
        self.storage = storage
        self.moderation = moderation
        self.faces: FaceMatcher = faces or build_face_matcher(settings)
        self.cipher = FieldCipher(settings.field_keyring)
        self.max_bytes = settings.media_max_upload_bytes
        self.worker_id = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:8]}"[-64:]
        self._wake = asyncio.Event()
        self._stop = asyncio.Event()

    # --- the loop --------------------------------------------------------------------------

    def notify(self) -> None:
        """A job was just queued: don't wait for the next poll."""
        self._wake.set()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()

    async def run(self) -> None:
        log.info("media_worker_started", worker=self.worker_id)
        last_sweep = float("-inf")
        while not self._stop.is_set():
            worked = False
            # Cleared before looking, so a job queued while this one is being
            # processed wakes the next wait rather than being slept past.
            self._wake.clear()
            try:
                worked = await self.process_next()
                if time.monotonic() - last_sweep >= SWEEP_EVERY_SECONDS:
                    last_sweep = time.monotonic()
                    await self.sweep()
            except OSError as exc:
                # The exception itself: the log policy writes its type (core.logging).
                log.warning("media_worker_waiting_db", error=exc)
                await asyncio.sleep(5.0)
            except Exception:
                log.exception("media_worker_error")
            if not worked and not self._stop.is_set():
                with suppress(TimeoutError):
                    await asyncio.wait_for(self._wake.wait(), timeout=POLL_SECONDS)
        log.info("media_worker_stopped", worker=self.worker_id)

    async def drain(self) -> int:
        """Processes every job that is due now (tests and one-off runs)."""
        count = 0
        while await self.process_next():
            count += 1
        return count

    # --- one job ---------------------------------------------------------------------------

    async def _claim(self) -> ClaimedJob | None:
        now = datetime.now(UTC)
        due = (
            select(MediaProcessingJob.id)
            .where(
                or_(
                    and_(
                        MediaProcessingJob.status == JobStatus.QUEUED,
                        MediaProcessingJob.available_at <= now,
                    ),
                    and_(
                        MediaProcessingJob.status == JobStatus.RUNNING,
                        MediaProcessingJob.locked_at < now - STALE_AFTER,
                    ),
                )
            )
            .order_by(MediaProcessingJob.available_at)
            .limit(1)
            .with_for_update(skip_locked=True)
            .scalar_subquery()
        )
        async with self.database.session() as db:
            row = (
                await db.execute(
                    update(MediaProcessingJob)
                    .where(MediaProcessingJob.id == due)
                    .values(
                        status=JobStatus.RUNNING,
                        attempts=MediaProcessingJob.attempts + 1,
                        locked_at=now,
                        locked_by=self.worker_id,
                    )
                    .returning(
                        MediaProcessingJob.id,
                        MediaProcessingJob.media_asset_id,
                        MediaProcessingJob.attempts,
                    )
                )
            ).first()
            await db.commit()
        if row is None:
            return None
        return ClaimedJob(id=row[0], asset_id=row[1], attempts=row[2])

    async def process_next(self) -> bool:
        """Claims and processes one due job. False when there was none."""
        job = await self._claim()
        if job is None:
            return False
        started = time.monotonic()
        outcome = await self._process(job)
        log.info(
            "media_job_finished",
            job_id=str(job.id),
            asset_id=str(job.asset_id),
            attempt=job.attempts,
            outcome=outcome,
            duration_ms=round((time.monotonic() - started) * 1000),
        )
        return True

    async def _process(self, job: ClaimedJob) -> str:
        async with self.database.session() as db:
            asset = await db.get(MediaAsset, job.asset_id)
        if asset is None or asset.status is not MediaStatus.PROCESSING:
            await self._settle(job, {"status": JobStatus.DONE}, None)
            return "skipped"
        if job.attempts > MAX_ATTEMPTS:  # it keeps dying mid-job: don't try forever
            return await self._fail(job, "worker_interrupted")
        try:
            data = await self.storage.read(asset.original_key, self.max_bytes)
            if data is None:
                return await self._reject(job, asset, "upload_missing")
            if len(data) > self.max_bytes:
                return await self._reject(job, asset, "too_large")
            if asset.content_type in video.ALLOWED_TYPES:
                made = await self._make_video(data, asset)
            else:
                made = await self._make_photo(data, asset)
            if made.verdict is not None and not made.verdict.approved:
                return await self._reject(job, asset, "not_allowed", made.verdict.record())
            if made.face == Verdict.NOT_YOU:
                return await self._reject(job, asset, "not_you", {"face": made.face})
            verdict = made.verdict
            keys = made.keys
            processed = made
        except video.VideoError as refused:
            return await self._reject(job, asset, refused.reason)
        except images.UnusablePhotoError as rejected:
            return await self._reject(job, asset, rejected.code)
        except ObjectStorageError:
            return await self._retry_later(job, "storage_unavailable")
        except ModerationUnavailableError:
            return await self._retry_later(job, "moderation_unavailable")
        except Exception:
            log.exception("media_job_error", job_id=str(job.id))
            return await self._retry_later(job, "unexpected_error")

        settled = await self._settle(
            job,
            {"status": JobStatus.DONE},
            {
                "status": MediaStatus.READY,
                "variants": keys,
                "width": processed.width,
                "height": processed.height,
                "duration_ms": processed.duration_ms,
                "processed_at": datetime.now(UTC),
                "moderation": _record_of(verdict, made.face),
                "failure_code": None,
            },
        )
        if settled is Settled.ASSET_GONE:
            await self._delete_objects([*keys.values(), asset.original_key])
        elif settled is Settled.DONE:
            await self._delete_objects([asset.original_key])
        return "ready" if settled is Settled.DONE else settled.value

    async def _make_photo(self, data: bytes, asset: MediaAsset) -> Made:
        processed = await asyncio.to_thread(images.process, data, asset.content_type)
        verdict = await self.moderation.check(processed.variants["large"])
        # Refused before anything is written, the way the video path does it.
        # Writing first and rejecting after would leave the image sitting in
        # the store until a lifecycle rule happened to find it.
        if not verdict.approved:
            return Made({}, None, None, None, verdict)
        face = await self._face(asset, processed.variants["large"])
        if face == Verdict.NOT_YOU:
            return Made({}, None, None, None, verdict, face)
        keys = {name: variant_key(asset.id, name) for name in processed.variants}
        for name, blob in processed.variants.items():
            await self.storage.write(keys[name], blob, VARIANT_CONTENT_TYPE, VARIANT_CACHE_CONTROL)
        return Made(keys, processed.width, processed.height, None, verdict, face)

    async def _face(self, asset: MediaAsset, image: bytes) -> str | None:
        """Whether a profile photo shows its owner (``None`` for other photos)."""
        if asset.purpose is not MediaPurpose.PROFILE_PHOTO:
            return None
        async with self.database.session() as db:
            stored = await db.get(FaceReference, asset.owner_id)
        if stored is None:
            # No live check face to compare with (an account vouched for by an
            # operator). Nothing to say either way.
            return Verdict.UNCHECKED.value
        reference = unseal(
            self.cipher.decrypt(stored.reference, purpose=FACE_PURPOSE, owner=str(asset.owner_id))
        )
        found = await asyncio.to_thread(self.faces.compare, image, reference)
        log.info("profile_photo_face", verdict=found.verdict.value, best=found.best)
        return found.verdict.value

    async def _make_video(self, data: bytes, asset: MediaAsset) -> Made:
        """Probe, re-encode to a known ceiling, and look at some frames.

        What the student sent is never served: it is thrown away and replaced
        with something the campus can afford to load. The frames are what the
        image moderator reads — see ``video`` for why that is weaker than
        moderating the video itself, and deliberately not described as more.
        """
        if not video.available():
            # Configured for video on a machine without ffmpeg. Retried rather
            # than rejected: the student's upload is fine, the server is not.
            raise ObjectStorageError("ffmpeg is not installed")
        with tempfile.TemporaryDirectory(prefix="cc-video-") as work:
            folder = Path(work)
            source = folder / f"source{video.ALLOWED_TYPES[asset.content_type]}"
            await asyncio.to_thread(source.write_bytes, data)
            info = await video.probe(source)
            encoded = folder / "out.mp4"
            await video.transcode(source, encoded, info)
            final = await video.probe(encoded)
            stills = await video.frames(encoded, folder, final, video.MODERATION_FRAMES)

            # Every frame has to pass: one still of something that should not
            # be there is enough to refuse the whole thing.
            verdict: ModerationVerdict | None = None
            for still in stills:
                verdict = await self.moderation.check(await asyncio.to_thread(still.read_bytes))
                if not verdict.approved:
                    return Made({}, None, None, None, verdict)
            # The first frame is the poster everyone sees: it has to be them too.
            face = await self._face(asset, await asyncio.to_thread(stills[0].read_bytes))
            if face == Verdict.NOT_YOU:
                return Made({}, None, None, None, verdict, face)

            keys = {
                "video": variant_key(asset.id, "video", ".mp4"),
                "poster": variant_key(asset.id, "poster"),
            }
            await self.storage.write(
                keys["video"],
                await asyncio.to_thread(encoded.read_bytes),
                "video/mp4",
                VARIANT_CACHE_CONTROL,
            )
            await self.storage.write(
                keys["poster"],
                await asyncio.to_thread(stills[0].read_bytes),
                VARIANT_CONTENT_TYPE,
                VARIANT_CACHE_CONTROL,
            )
        return Made(keys, final.width, final.height, final.duration_ms, verdict, face)

    # --- outcomes --------------------------------------------------------------------------

    async def _settle(
        self, job: ClaimedJob, job_values: dict[str, Any], asset_values: dict[str, Any] | None
    ) -> Settled:
        """Records an outcome, if the job is still this worker's and the photo is
        still waiting for it."""
        async with self.database.session() as db:
            ours = (
                await db.execute(
                    update(MediaProcessingJob)
                    .where(
                        MediaProcessingJob.id == job.id,
                        MediaProcessingJob.locked_by == self.worker_id,
                        MediaProcessingJob.status == JobStatus.RUNNING,
                    )
                    .values(**job_values)
                    .returning(MediaProcessingJob.id)
                )
            ).first()
            if ours is None:
                await db.rollback()
                return Settled.LOST_JOB
            if asset_values is not None:
                changed = (
                    await db.execute(
                        update(MediaAsset)
                        .where(
                            MediaAsset.id == job.asset_id,
                            MediaAsset.status == MediaStatus.PROCESSING,
                        )
                        .values(**asset_values)
                        .returning(MediaAsset.id)
                    )
                ).first()
                if changed is None:
                    await db.commit()
                    return Settled.ASSET_GONE
            await db.commit()
        return Settled.DONE

    async def _reject(
        self,
        job: ClaimedJob,
        asset: MediaAsset,
        code: str,
        moderation: dict[str, object] | None = None,
    ) -> str:
        settled = await self._settle(
            job,
            {"status": JobStatus.DONE, "last_error_code": code},
            {
                "status": MediaStatus.REJECTED,
                "failure_code": code,
                "processed_at": datetime.now(UTC),
                "moderation": moderation,
            },
        )
        if settled is not Settled.LOST_JOB:
            await self._delete_objects([asset.original_key])
        return f"rejected:{code}"

    async def _retry_later(self, job: ClaimedJob, code: str) -> str:
        if job.attempts >= MAX_ATTEMPTS:
            return await self._fail(job, code)
        delay = BACKOFF_SECONDS[min(job.attempts, len(BACKOFF_SECONDS)) - 1]
        await self._settle(
            job,
            {
                "status": JobStatus.QUEUED,
                "available_at": datetime.now(UTC) + timedelta(seconds=delay),
                "last_error_code": code,
                "locked_at": None,
                "locked_by": None,
            },
            None,
        )
        return f"retry:{code}"

    async def _fail(self, job: ClaimedJob, code: str) -> str:
        # The original stays (for a day) so the student can retry without re-uploading.
        await self._settle(
            job,
            {"status": JobStatus.FAILED, "last_error_code": code},
            {"status": MediaStatus.FAILED, "failure_code": "processing_failed"},
        )
        return f"failed:{code}"

    async def _delete_objects(self, keys: list[str]) -> None:
        # On failure, the bucket's lifecycle rule and the sweep remove what's left.
        with suppress(ObjectStorageError):
            await self.storage.delete(keys)

    # --- the sweep -------------------------------------------------------------------------

    async def sweep(self) -> None:
        now = datetime.now(UTC)
        async with self.database.session() as db:
            abandoned = (
                await db.scalars(
                    select(MediaAsset.id)
                    .where(
                        MediaAsset.status == MediaStatus.PENDING_UPLOAD,
                        MediaAsset.upload_expires_at < now - UPLOAD_GRACE,
                    )
                    .limit(SWEEP_BATCH)
                    .with_for_update(skip_locked=True)
                )
            ).all()
            # Never on a profile or a live Campus post. The row lock plus the
            # updated_at check keep this from racing a profile save that is
            # attaching the same photo (that save locks the row and touches
            # updated_at); posting touches it the same way.
            unused = (
                await db.scalars(
                    select(MediaAsset.id)
                    .where(
                        MediaAsset.status.in_(
                            [MediaStatus.READY, MediaStatus.REJECTED, MediaStatus.FAILED]
                        ),
                        MediaAsset.updated_at < now - UNUSED_AFTER,
                        ~exists().where(ProfilePhoto.media_asset_id == MediaAsset.id),
                        ~exists().where(CampusPost.media_asset_id == MediaAsset.id),
                        ~exists().where(IdCardCheck.media_asset_id == MediaAsset.id),
                    )
                    .limit(SWEEP_BATCH)
                    .with_for_update(of=MediaAsset, skip_locked=True)
                )
            ).all()
            if abandoned:
                await db.execute(
                    update(MediaAsset)
                    .where(MediaAsset.id.in_(abandoned))
                    .values(
                        status=MediaStatus.DELETED, deleted_at=now, failure_code="upload_expired"
                    )
                )
            if unused:
                await db.execute(
                    update(MediaAsset)
                    .where(MediaAsset.id.in_(unused))
                    .values(status=MediaStatus.DELETED, deleted_at=now)
                )
            await db.commit()
            leftovers = (
                await db.scalars(
                    select(MediaAsset)
                    .where(MediaAsset.status == MediaStatus.DELETED, MediaAsset.purged_at.is_(None))
                    .limit(SWEEP_BATCH)
                )
            ).all()
            await purge(db, self.storage, leftovers)
        if abandoned or unused or leftovers:
            log.info(
                "media_sweep",
                abandoned=len(abandoned),
                unused=len(unused),
                purged=len(leftovers),
            )
