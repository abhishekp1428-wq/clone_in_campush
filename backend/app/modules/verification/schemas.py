"""Human check API models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.core.schemas import ApiModel

Move = Literal["turn_left", "turn_right", "blink", "smile", "look_up", "look_down", "open_mouth"]
# A 640x480 JPEG from the phone is 30 to 80 KB; base64 adds a third.
Photo = Annotated[str, Field(min_length=1, max_length=250_000)]


class LivenessSessionResponse(ApiModel):
    id: uuid.UUID
    provider: Literal["face_challenge", "local_dev"]
    # How many moves follow the photo looking straight at the camera. Which
    # ones, the server reveals one at a time.
    moves: int
    expires_at: datetime
    expires_in_seconds: int


class LivenessStepRequest(ApiModel):
    # 0 for the photo looking straight at the camera, then 1, 2, 3 for the
    # moves in the order revealed.
    step: int = Field(ge=0, le=10)
    # A base64 JPEG. Read once and dropped; never stored.
    photo: Photo


class LivenessStepResponse(ApiModel):
    # next: show ``move`` and send its photo as step ``step``. The rest are
    # the server's decision.
    status: Literal["next", "succeeded", "failed", "expired"]
    move: Move | None = None
    step: int | None = None
    # Why a check didn't pass: no_face, many_faces, too_far, not_straight,
    # move_not_seen, not_same_person, not_live, too_slow, bad_frames, expired.
    reason: str | None = None
    human_verified: bool
