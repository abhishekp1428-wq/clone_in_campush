"""Media DTOs.

Object keys never appear in a response: clients see asset ids and signed URLs.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel

#: Video is only ever accepted on a Campus post, and only when the server is
#: configured for it (``MEDIA_VIDEO_ENABLED``): the type being listed here is
#: not the same as the server being willing to take one.
UploadContentType = Literal["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"]
VisibleStatus = Literal["pending_upload", "processing", "ready", "rejected", "failed"]
# What the photo is for. A Campus post's photo can never be put on a profile, and
# a profile photo can never be posted, so one deletion cannot reach the other.
# (College ID cards no longer travel this way: they are sent straight to the
# card check, read in memory and never stored.)
UploadPurpose = Literal["profile_photo", "campus_post"]


class UploadRequest(ApiModel):
    content_type: UploadContentType
    # The exact size of the file that will be uploaded. The storage policy
    # refuses any other size.
    bytes: int = Field(ge=1)
    purpose: UploadPurpose = "profile_photo"


class PresignedUpload(ApiModel):
    """POST ``fields`` and then the file (as the last form field, named ``file``) to ``url``."""

    url: str
    fields: dict[str, str]
    expires_at: datetime


class PhotoOut(ApiModel):
    """A processed photo. The URLs are signed and expire (re-read the profile for new ones).

    A video arrives in the same shape, because every screen that shows media
    already handles this one: ``url`` and ``thumbnailUrl`` are its poster
    frame, so anything that only knows how to draw a picture still draws
    something true. ``videoUrl`` is what a player needs, and is the only way
    to tell the two apart.
    """

    id: uuid.UUID
    url: str
    thumbnail_url: str
    width: int
    height: int
    #: Set only on a video; null on a photo.
    video_url: str | None = None
    duration_ms: int | None = None


class MediaAssetOut(ApiModel):
    id: uuid.UUID
    status: VisibleStatus
    # Why a photo was refused or failed: unsupported_format, content_mismatch,
    # unreadable, too_small, too_large, not_allowed, upload_missing,
    # size_mismatch, processing_failed.
    failure_code: str | None
    # A failed photo can be processed again without uploading it again.
    retryable: bool
    photo: PhotoOut | None


class UploadAuthorization(ApiModel):
    asset: MediaAssetOut
    upload: PresignedUpload


class ProfilePhotosUpdate(ApiModel):
    """The student's photos in order; the first is the main photo. Photos left out
    are deleted."""

    asset_ids: list[uuid.UUID] = Field(max_length=6)


class ProfilePhotosResponse(ApiModel):
    photos: list[PhotoOut]
    minimum: int
    maximum: int
