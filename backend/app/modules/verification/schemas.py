"""Human check API models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.core.schemas import ApiModel

Move = Literal["turn_left", "turn_right", "blink", "smile"]
# A 640x480 JPEG from the phone is 30 to 80 KB; base64 adds a third. Four at
# this most still fit the API's 1 MiB request limit.
Photo = Annotated[str, Field(min_length=1, max_length=250_000)]


class LivenessSessionResponse(ApiModel):
    id: uuid.UUID
    provider: Literal["face_challenge", "local_dev"]
    # The moves to ask for, in this order.
    challenges: list[Move]
    expires_at: datetime
    expires_in_seconds: int


class LivenessResultRequest(ApiModel):
    # Base64 JPEGs: looking straight at the camera first, then one per move in
    # the order asked. Read once and dropped; never stored.
    photos: list[Photo] = Field(default_factory=list, max_length=4)


class LivenessResultResponse(ApiModel):
    status: Literal["succeeded", "failed", "expired"]
    # Why a check didn't pass: no_face, many_faces, too_far, not_straight,
    # move_not_seen, bad_frames, expired.
    reason: str | None
    human_verified: bool
