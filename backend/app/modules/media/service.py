"""Media: upload authorisations, completion, retries, deletion, profile photo
order and signed viewing URLs.

Ownership is checked on every call: an asset id that isn't the caller's reads
as not found, whoever it belongs to. Object keys are always built here from
the owner's and the asset's ids; nothing a client sends becomes part of a key.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, conflict, not_found, service_unavailable, unprocessable
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import JobStatus, MediaPurpose, MediaStatus
from app.db.models import MediaAsset, MediaProcessingJob, ProfilePhoto, User
from app.infra.storage import ObjectStorage, ObjectStorageError, PresignedPost
from app.modules.media import video
from app.modules.media.schemas import MediaAssetOut, PhotoOut, VisibleStatus

log = get_logger(__name__)

PHOTO_LIMITS = (2, 6)  # the minimum a finished profile keeps, and the maximum
MAX_PENDING_UPLOADS = 12
VARIANT_CONTENT_TYPE = "image/jpeg"
VARIANT_CACHE_CONTROL = "private, max-age=86400, immutable"
_URL_CACHE_PREFIX = "media:url:"
_VISIBLE: dict[MediaStatus, VisibleStatus] = {
    MediaStatus.PENDING_UPLOAD: "pending_upload",
    MediaStatus.PROCESSING: "processing",
    MediaStatus.READY: "ready",
    MediaStatus.REJECTED: "rejected",
    MediaStatus.FAILED: "failed",
}


def original_key(owner_id: uuid.UUID, asset_id: uuid.UUID) -> str:
    return f"uploads/{owner_id}/{asset_id}/original"


def _names(asset: MediaAsset) -> tuple[str, ...]:
    return ("video", "poster") if "video" in asset.variants else ("large", "small")


def _shows(asset: MediaAsset) -> bool:
    """Whether everything needed to draw this is there."""
    return set(_names(asset)) <= set(asset.variants)


def variant_key(asset_id: uuid.UUID, variant: str, extension: str = ".jpg") -> str:
    # No owner id: these paths appear in URLs other students see.
    return f"media/{asset_id}/{variant}{extension}"


def stored_keys(asset: MediaAsset) -> list[str]:
    return [asset.original_key, *[str(key) for key in asset.variants.values()]]


def asset_not_found() -> AppError:
    return not_found("media_not_found", "That photo doesn't exist.")


def storage_unavailable() -> AppError:
    return service_unavailable("media_storage_unavailable", "Photos can't be saved right now.")


# --- signed viewing URLs -------------------------------------------------------------------


class MediaUrls:
    """Signs viewing URLs. A URL is reused for half its lifetime (cached in Redis),
    so browsers can cache the image and every URL handed out still has at least
    half of ``MEDIA_VIEW_URL_TTL_SECONDS`` to live."""

    def __init__(self, storage: ObjectStorage, redis: Redis, ttl_seconds: int) -> None:
        self.storage = storage
        self.redis = redis
        self.ttl = ttl_seconds

    async def sign(self, keys: Sequence[str]) -> dict[str, str]:
        unique = list(dict.fromkeys(keys))
        if not unique:
            return {}
        cache_keys = [f"{_URL_CACHE_PREFIX}{key}" for key in unique]
        try:
            cached = await self.redis.mget(cache_keys)
        except RedisError:
            cached = [None] * len(unique)
        signed: dict[str, str] = {}
        fresh: dict[str, str] = {}
        for key, value in zip(unique, cached, strict=True):
            if value:
                signed[key] = value.decode() if isinstance(value, bytes) else str(value)
            else:
                fresh[key] = self.storage.view_url(key, self.ttl)
        if fresh:
            try:
                async with self.redis.pipeline(transaction=False) as pipe:
                    for key, url in fresh.items():
                        pipe.set(f"{_URL_CACHE_PREFIX}{key}", url, ex=self.ttl // 2)
                    await pipe.execute()
            except RedisError:
                log.warning("media_url_cache_unavailable")
        return signed | fresh

    async def photos(self, assets: Sequence[MediaAsset]) -> list[PhotoOut]:
        # Ready always has its variants (the worker writes them together);
        # anything else is skipped rather than failing the whole response. A
        # video has a poster and the file; a photo has its two sizes.
        ready = [a for a in assets if a.status is MediaStatus.READY and _shows(a)]
        wanted: list[str] = []
        for asset in ready:
            wanted += [str(asset.variants[name]) for name in _names(asset)]
        urls = await self.sign(wanted)
        out: list[PhotoOut] = []
        for asset in ready:
            moving = "video" in asset.variants
            still = str(asset.variants["poster" if moving else "large"])
            thumb = str(asset.variants["poster" if moving else "small"])
            out.append(
                PhotoOut(
                    id=asset.id,
                    url=urls[still],
                    thumbnail_url=urls[thumb],
                    width=asset.width or 0,
                    height=asset.height or 0,
                    video_url=urls[str(asset.variants["video"])] if moving else None,
                    duration_ms=asset.duration_ms if moving else None,
                )
            )
        return out

    async def asset(self, asset: MediaAsset) -> MediaAssetOut:
        status = _VISIBLE.get(asset.status)
        if status is None:  # deleted: never returned
            raise asset_not_found()
        photos = await self.photos([asset])
        return MediaAssetOut(
            id=asset.id,
            status=status,
            failure_code=asset.failure_code,
            retryable=asset.status is MediaStatus.FAILED,
            photo=photos[0] if photos else None,
        )


# --- uploads -------------------------------------------------------------------------------


def _check_kind(settings: Settings, content_type: str, purpose: MediaPurpose) -> None:
    """What may be uploaded, and where it may go.

    A video is only ever a Campus post, and only when the server has been
    configured for one: ffmpeg has to be on the machine and the worker has to
    be somewhere it can use every core without starving the API.
    """
    if content_type not in video.ALLOWED_TYPES:
        return
    if not settings.media_video_enabled:
        raise unprocessable("video_not_enabled", "Videos aren't switched on yet.")
    if purpose is not MediaPurpose.CAMPUS_POST:
        raise unprocessable("video_not_allowed_here", "That can only be a photo.")


async def create_upload(
    db: AsyncSession,
    storage: ObjectStorage,
    limiter: RateLimiter,
    settings: Settings,
    owner_id: uuid.UUID,
    content_type: str,
    size: int,
    purpose: MediaPurpose = MediaPurpose.PROFILE_PHOTO,
) -> tuple[MediaAsset, PresignedPost]:
    _check_kind(settings, content_type, purpose)
    if size > settings.media_max_upload_bytes:
        limit_mb = settings.media_max_upload_bytes // (1024 * 1024)
        raise unprocessable(
            "photo_too_large",
            f"Photos must be under {limit_mb} MB.",
            fields={"bytes": f"At most {settings.media_max_upload_bytes} bytes."},
        )
    now = datetime.now(UTC)
    pending = await db.scalar(
        select(func.count())
        .select_from(MediaAsset)
        .where(
            MediaAsset.owner_id == owner_id,
            MediaAsset.status == MediaStatus.PENDING_UPLOAD,
            MediaAsset.upload_expires_at > now,
        )
    )
    if (pending or 0) >= MAX_PENDING_UPLOADS:
        raise AppError(
            429,
            "too_many_pending_uploads",
            "Finish the uploads in progress first.",
            retry_after=settings.media_upload_url_ttl_seconds,
        )
    await limiter.hit(
        Limit("media_upload", settings.media_upload_daily_limit, 86_400), str(owner_id)
    )

    asset_id = uuid7()
    key = original_key(owner_id, asset_id)
    try:
        post = await storage.presigned_post(
            key, content_type, size, settings.media_upload_url_ttl_seconds
        )
    except ObjectStorageError as exc:
        raise storage_unavailable() from exc
    asset = MediaAsset(
        id=asset_id,
        owner_id=owner_id,
        purpose=purpose,
        status=MediaStatus.PENDING_UPLOAD,
        content_type=content_type,
        declared_bytes=size,
        original_key=key,
        variants={},
        upload_expires_at=post.expires_at,
    )
    db.add(asset)
    await db.commit()
    return asset, post


async def owned_asset(
    db: AsyncSession, owner_id: uuid.UUID, asset_id: uuid.UUID, *, lock: bool = False
) -> MediaAsset:
    statement = select(MediaAsset).where(
        MediaAsset.id == asset_id,
        MediaAsset.owner_id == owner_id,
        MediaAsset.status != MediaStatus.DELETED,
    )
    if lock:
        statement = statement.with_for_update()
    asset = await db.scalar(statement)
    if asset is None:
        raise asset_not_found()
    return asset


def _queue(db: AsyncSession, job: MediaProcessingJob | None, asset: MediaAsset) -> None:
    now = datetime.now(UTC)
    if job is None:
        db.add(
            MediaProcessingJob(
                media_asset_id=asset.id, status=JobStatus.QUEUED, attempts=0, available_at=now
            )
        )
        return
    job.status = JobStatus.QUEUED
    job.attempts = 0
    job.available_at = now
    job.locked_at = None
    job.locked_by = None
    job.last_error_code = None


async def complete_upload(
    db: AsyncSession, storage: ObjectStorage, owner_id: uuid.UUID, asset_id: uuid.UUID
) -> MediaAsset:
    """The browser says the upload finished. The store is asked, not the browser:
    the object must exist with exactly the declared size. Then it is queued for
    processing. Calling it again is harmless."""
    asset = await owned_asset(db, owner_id, asset_id, lock=True)
    if asset.status is not MediaStatus.PENDING_UPLOAD:
        return asset  # already completed (a retried request)
    try:
        stored = await storage.head(asset.original_key)
    except ObjectStorageError as exc:
        raise storage_unavailable() from exc
    if stored is None:
        now = datetime.now(UTC)
        if asset.upload_expires_at <= now:
            asset.status = MediaStatus.DELETED
            asset.failure_code = "upload_expired"
            asset.deleted_at = now
            await db.commit()
            raise conflict("upload_expired", "That upload took too long. Try the photo again.")
        raise conflict("upload_not_received", "The photo hasn't arrived yet. Try again.")
    if stored.size != asset.declared_bytes:
        asset.status = MediaStatus.REJECTED
        asset.failure_code = "size_mismatch"
        await db.commit()
        await _delete_quietly(storage, [asset.original_key])
        raise unprocessable("upload_size_mismatch", "That upload doesn't match the photo chosen.")
    asset.status = MediaStatus.PROCESSING
    asset.uploaded_at = datetime.now(UTC)
    job = await db.scalar(
        select(MediaProcessingJob).where(MediaProcessingJob.media_asset_id == asset.id)
    )
    _queue(db, job, asset)
    await db.commit()
    return asset


async def retry_processing(
    db: AsyncSession, storage: ObjectStorage, owner_id: uuid.UUID, asset_id: uuid.UUID
) -> MediaAsset:
    """Processes a failed photo again (its original is kept for a day)."""
    asset = await owned_asset(db, owner_id, asset_id, lock=True)
    if asset.status is MediaStatus.PROCESSING:
        return asset
    if asset.status is not MediaStatus.FAILED:
        raise conflict("media_not_retryable", "Only a photo that failed can be tried again.")
    try:
        stored = await storage.head(asset.original_key)
    except ObjectStorageError as exc:
        raise storage_unavailable() from exc
    if stored is None or stored.size != asset.declared_bytes:
        raise conflict("upload_again", "Upload this photo again.")
    asset.status = MediaStatus.PROCESSING
    asset.failure_code = None
    job = await db.scalar(
        select(MediaProcessingJob).where(MediaProcessingJob.media_asset_id == asset.id)
    )
    _queue(db, job, asset)
    await db.commit()
    return asset


# --- profile photos ---------------------------------------------------------------------------


async def profile_photo_assets(db: AsyncSession, user_id: uuid.UUID) -> list[MediaAsset]:
    """The student's profile photos in order (position 0 is the main photo)."""
    rows = await db.scalars(
        select(MediaAsset)
        .join(ProfilePhoto, ProfilePhoto.media_asset_id == MediaAsset.id)
        .where(ProfilePhoto.user_id == user_id, MediaAsset.status == MediaStatus.READY)
        .order_by(ProfilePhoto.position)
    )
    return list(rows.all())


async def profile_photos_for(
    db: AsyncSession, user_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[MediaAsset]]:
    """Several students' profile photos in one query (Discover and public profiles)."""
    if not user_ids:
        return {}
    rows = await db.execute(
        select(ProfilePhoto.user_id, MediaAsset)
        .join(MediaAsset, ProfilePhoto.media_asset_id == MediaAsset.id)
        .where(ProfilePhoto.user_id.in_(user_ids), MediaAsset.status == MediaStatus.READY)
        .order_by(ProfilePhoto.user_id, ProfilePhoto.position)
    )
    found: dict[uuid.UUID, list[MediaAsset]] = {user_id: [] for user_id in user_ids}
    for user_id, asset in rows.tuples().all():
        found[user_id].append(asset)
    return found


@dataclass(frozen=True)
class PhotoChange:
    photos: list[MediaAsset]
    removed: list[MediaAsset]


async def set_profile_photos(
    db: AsyncSession,
    user_id: uuid.UUID,
    asset_ids: Sequence[uuid.UUID],
    *,
    profile_complete: bool,
    ip_hash: str | None,
) -> PhotoChange:
    """Makes ``asset_ids`` the student's photos, in that order. Every id must be
    the student's own processed photo. Photos that were on the profile and are
    left out are deleted. A finished profile keeps at least the minimum."""
    minimum, maximum = PHOTO_LIMITS
    wanted = list(asset_ids)
    if len(set(wanted)) != len(wanted):
        raise unprocessable("photos_duplicate", "Each photo can only be used once.")
    if len(wanted) > maximum:
        raise unprocessable("photos_maximum", f"A profile holds at most {maximum} photos.")
    if profile_complete and len(wanted) < minimum:
        raise unprocessable("photos_minimum", f"Keep at least {minimum} photos on your profile.")

    # One change at a time per student (two devices saving at once).
    await db.execute(select(User.id).where(User.id == user_id).with_for_update())
    current = list(
        (
            await db.scalars(
                select(ProfilePhoto.media_asset_id)
                .where(ProfilePhoto.user_id == user_id)
                .order_by(ProfilePhoto.position)
            )
        ).all()
    )
    involved = set(wanted) | set(current)
    assets = {
        asset.id: asset
        for asset in (
            await db.scalars(
                select(MediaAsset)
                .where(MediaAsset.id.in_(involved), MediaAsset.owner_id == user_id)
                .with_for_update()
            )
        ).all()
    }
    for asset_id in wanted:
        asset = assets.get(asset_id)
        if (
            asset is None
            or asset.status is MediaStatus.DELETED
            or asset.purpose is not MediaPurpose.PROFILE_PHOTO
        ):
            raise unprocessable("photo_not_found", "One of these photos no longer exists.")
        if asset.status is not MediaStatus.READY:
            raise unprocessable("photo_not_ready", "Wait for every photo to finish processing.")
    # The first photo is the one everybody sees: it has to show the student
    # (``app.modules.faces``). Photos from before the face check say nothing.
    if wanted and (assets[wanted[0]].moderation or {}).get("face") == "no_face":
        raise unprocessable(
            "main_photo_face",
            "Your first photo needs to show your face. Put a photo of you first.",
        )

    now = datetime.now(UTC)
    await db.execute(delete(ProfilePhoto).where(ProfilePhoto.user_id == user_id))
    for position, asset_id in enumerate(wanted):
        db.add(ProfilePhoto(user_id=user_id, media_asset_id=asset_id, position=position))
        # Touching the row keeps the unused-upload sweep away from it (see worker.py).
        assets[asset_id].updated_at = now
    kept = set(wanted)
    removed = [assets[a] for a in current if a not in kept and a in assets]
    for asset in removed:
        asset.status = MediaStatus.DELETED
        asset.deleted_at = now
    if wanted != current:
        record_audit(
            db,
            "profile.photos_updated",
            actor_user_id=user_id,
            target_type="profile",
            target_id=user_id,
            ip_hash=ip_hash,
            details={"count": len(wanted), "removed": len(removed)},
        )
    await db.flush()
    return PhotoChange(photos=[assets[a] for a in wanted], removed=removed)


async def delete_asset(
    db: AsyncSession,
    owner_id: uuid.UUID,
    asset_id: uuid.UUID,
    *,
    profile_complete: bool,
    ip_hash: str | None,
) -> MediaAsset:
    """Deletes one of the student's photos (a profile photo is removed from the
    profile first, keeping the minimum on a finished profile)."""
    # Same lock order as set_profile_photos: the student first, then the asset.
    await db.execute(select(User.id).where(User.id == owner_id).with_for_update())
    asset = await owned_asset(db, owner_id, asset_id, lock=True)
    attached = list(
        (
            await db.scalars(
                select(ProfilePhoto.media_asset_id)
                .where(ProfilePhoto.user_id == owner_id)
                .order_by(ProfilePhoto.position)
            )
        ).all()
    )
    if asset.id in attached:
        change = await set_profile_photos(
            db,
            owner_id,
            [a for a in attached if a != asset.id],
            profile_complete=profile_complete,
            ip_hash=ip_hash,
        )
        return change.removed[0]
    asset.status = MediaStatus.DELETED
    asset.deleted_at = datetime.now(UTC)
    await db.flush()
    return asset


# --- removing stored objects ---------------------------------------------------------------


async def _delete_quietly(storage: ObjectStorage, keys: Sequence[str]) -> bool:
    try:
        await storage.delete(keys)
    except ObjectStorageError:
        return False
    return True


async def purge(db: AsyncSession, storage: ObjectStorage, assets: Sequence[MediaAsset]) -> None:
    """Deletes deleted assets' objects from the store. Whatever fails now is
    retried by the worker's sweep (``purged_at`` stays empty until it works)."""
    for asset in assets:
        if await _delete_quietly(storage, stored_keys(asset)):
            await db.execute(
                update(MediaAsset)
                .where(MediaAsset.id == asset.id, MediaAsset.status == MediaStatus.DELETED)
                .values(purged_at=datetime.now(UTC), variants={})
            )
    await db.commit()
