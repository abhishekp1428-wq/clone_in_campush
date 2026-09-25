"""Liveness API models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from app.core.schemas import ApiModel


class LivenessCredentials(ApiModel):
    """Short-lived AWS credentials that can only start this kind of check."""

    access_key_id: str
    secret_access_key: str
    session_token: str
    expiration: datetime


class LivenessSessionResponse(ApiModel):
    id: uuid.UUID
    provider: Literal["aws_rekognition", "local_dev"]
    # The session id the provider's client component needs.
    provider_session_id: str
    region: str | None
    credentials: LivenessCredentials | None
    expires_at: datetime
    expires_in_seconds: int


class LivenessResultResponse(ApiModel):
    status: Literal["succeeded", "failed", "expired"]
    # Why a check didn't pass: low_confidence, provider_failed, expired, abandoned.
    reason: str | None
    human_verified: bool
