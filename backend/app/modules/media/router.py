"""/v1/media (uploads and their processing) and /v1/profile/me/photos (the
profile's photos and their order).

Every endpoint needs a verified student and touches only their own media.
Uploading is three steps: ask for an upload (``POST /media/uploads``), send
the file straight to the store with the returned form, then say it's done
(``POST /media/{id}/complete``). Processing runs in the background; poll
``GET /media/{id}`` until the photo is ready, rejected or failed.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.db.enums import MediaPurpose
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.colleges.service import require_membership
from app.modules.media import service
from app.modules.media.deps import MediaProcessorDep, MediaUrlsDep, StorageDep
from app.modules.media.schemas import (
    MediaAssetOut,
    PresignedUpload,
    ProfilePhotosResponse,
    ProfilePhotosUpdate,
    UploadAuthorization,
    UploadRequest,
)
from app.modules.media.service import MediaUrls
from app.modules.profiles.service import profile_is_complete, refresh_completeness
from app.modules.verification.deps import CurrentStudentDep, VerifiedHumanDep

router = APIRouter(
    tags=["media"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.post(
    "/media/uploads",
    status_code=status.HTTP_201_CREATED,
    response_model=UploadAuthorization,
    summary="Ask to upload one photo (returns a short-lived upload form for the store)",
)
async def create_upload(
    body: UploadRequest,
    human: VerifiedHumanDep,
    db: SessionDep,
    storage: StorageDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
    settings: SettingsDep,
) -> UploadAuthorization:
    # A college ID is the one photograph that may be sent before a college is
    # known — it is what proves one. Everything else is part of being in the
    # app, so it waits until the student is.
    purpose = MediaPurpose(body.purpose)
    if purpose is not MediaPurpose.ID_CARD:
        await require_membership(db, human.id)
    asset, post = await service.create_upload(
        db,
        storage,
        limiter,
        settings,
        human.id,
        body.content_type,
        body.bytes,
        purpose,
    )
    return UploadAuthorization(
        asset=await urls.asset(asset),
        upload=PresignedUpload(url=post.url, fields=post.fields, expires_at=post.expires_at),
    )


@router.post(
    "/media/{asset_id}/complete",
    response_model=MediaAssetOut,
    summary="The upload finished: check it arrived and start processing",
)
async def complete_upload(
    asset_id: uuid.UUID,
    human: VerifiedHumanDep,
    db: SessionDep,
    storage: StorageDep,
    urls: MediaUrlsDep,
    processor: MediaProcessorDep,
) -> MediaAssetOut:
    # Finishing an upload only ever touches the student's own asset, and what
    # they were allowed to start is already settled above.
    asset = await service.complete_upload(db, storage, human.id, asset_id)
    processor.notify()
    return await urls.asset(asset)


@router.get("/media/{asset_id}", response_model=MediaAssetOut, summary="A photo's processing state")
async def get_asset(
    asset_id: uuid.UUID, human: VerifiedHumanDep, db: SessionDep, urls: MediaUrlsDep
) -> MediaAssetOut:
    return await urls.asset(await service.owned_asset(db, human.id, asset_id))


@router.post(
    "/media/{asset_id}/retry",
    response_model=MediaAssetOut,
    summary="Process a failed photo again",
)
async def retry_asset(
    asset_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    storage: StorageDep,
    urls: MediaUrlsDep,
    processor: MediaProcessorDep,
) -> MediaAssetOut:
    asset = await service.retry_processing(db, storage, student.user.id, asset_id)
    processor.notify()
    return await urls.asset(asset)


@router.delete(
    "/media/{asset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a photo (a profile photo is taken off the profile too)",
)
async def delete_asset(
    asset_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    storage: StorageDep,
    ip_hash: IpHashDep,
) -> None:
    user_id = student.user.id
    asset = await service.delete_asset(
        db,
        user_id,
        asset_id,
        profile_complete=await profile_is_complete(db, user_id),
        ip_hash=ip_hash,
    )
    await refresh_completeness(db, user_id)
    await db.commit()
    await service.purge(db, storage, [asset])


# --- the profile's photos ---------------------------------------------------------------------


async def _photos_response(
    db: AsyncSession, urls: MediaUrls, user_id: uuid.UUID
) -> ProfilePhotosResponse:
    minimum, maximum = service.PHOTO_LIMITS
    assets = await service.profile_photo_assets(db, user_id)
    return ProfilePhotosResponse(photos=await urls.photos(assets), minimum=minimum, maximum=maximum)


@router.get(
    "/profile/me/photos",
    response_model=ProfilePhotosResponse,
    summary="The student's profile photos in order (the first is the main photo)",
)
async def get_profile_photos(
    student: CurrentStudentDep, db: SessionDep, urls: MediaUrlsDep
) -> ProfilePhotosResponse:
    return await _photos_response(db, urls, student.user.id)


@router.put(
    "/profile/me/photos",
    response_model=ProfilePhotosResponse,
    summary="Set the profile photos and their order; photos left out are deleted",
)
async def put_profile_photos(
    body: ProfilePhotosUpdate,
    student: CurrentStudentDep,
    db: SessionDep,
    storage: StorageDep,
    urls: MediaUrlsDep,
    ip_hash: IpHashDep,
) -> ProfilePhotosResponse:
    user_id = student.user.id
    change = await service.set_profile_photos(
        db,
        user_id,
        body.asset_ids,
        profile_complete=await profile_is_complete(db, user_id),
        ip_hash=ip_hash,
    )
    await refresh_completeness(db, user_id)
    await db.commit()
    if change.removed:
        await service.purge(db, storage, change.removed)
    return await _photos_response(db, urls, user_id)
