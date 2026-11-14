"""ID check DTOs.

No student-facing response ever carries the photograph or its asset id: the
image exists only for the operator who decides, and is deleted with the
decision.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import IdCardKind, IdCheckStatus


class IdCardSubmit(ApiModel):
    """A photograph uploaded with purpose ``id_card`` and processed."""

    kind: IdCardKind
    media_asset_id: uuid.UUID


class IdCheckOut(ApiModel):
    """Where the student's check stands.

    ``none`` means they haven't sent one yet. ``reason`` is only set on a
    refusal, and says what to do differently.
    """

    status: IdCheckStatus | Literal["none"]
    kind: IdCardKind | None = None
    reason: str | None = None
    submitted_at: datetime | None = None
    decided_at: datetime | None = None


class IdCheckReviewOut(ApiModel):
    """One check in the operator's queue, with the photograph to look at."""

    id: uuid.UUID
    user_id: uuid.UUID
    kind: IdCardKind
    # Signed and short-lived; absent once the decision is made and the image gone.
    photo_url: str | None
    college_name: str | None
    student_name: str | None
    submitted_at: datetime


class IdCheckDecision(ApiModel):
    approve: bool
    # Shown to the student when refused, so it has to say what to fix.
    reason: str = Field(default="", max_length=200)
    # Which college the card is from. Required only for a student who has none —
    # one who joined with an address their college doesn't issue — because for
    # them this approval is what grants it. Ignored when the address already did.
    college_slug: str | None = Field(default=None, max_length=64)
