"""Media DTOs.

Object keys never appear in a response: clients see asset ids and signed URLs.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel

UploadContentType = Literal["image/jpeg", "image/png", "image/webp"]
VisibleStatus = Literal["pending_upload", "processing", "ready", "rejected", "failed"]
# What the photo is for. A Campus post's photo can never be put on a profile, and
# a profile photo can never be posted, so one deletion cannot reach the other.
UploadPurpose = Literal["profile_photo", "campus_post", "id_card"]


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
    """A processed photo. The URLs are signed and expire (re-read the profile for new ones)."""

    id: uuid.UUID
    url: str
    thumbnail_url: str
    width: int
    height: int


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
