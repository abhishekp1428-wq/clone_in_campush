"""ID check DTOs.

No response ever carries the photograph or anything read off the card. The
student hears only the answer; the owner's admin role alone can see the stored
details (``StudentRecordOut``).
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import IdCardKind, IdCheckStatus

# A 1600-pixel JPEG of a card is 200 to 600 KB; base64 adds a third. This
# still fits the API's 1 MiB request limit.
CardPhoto = Annotated[str, Field(min_length=1, max_length=950_000)]


class IdCardSubmit(ApiModel):
    """A photo of the card, taken in the app, as a base64 JPEG. Read and dropped."""

    kind: IdCardKind
    photo: CardPhoto
    # Library cards print no date of birth, so the student types it. Ignored for
    # a college ID, whose printed date is used.
    date_of_birth: date | None = None


class IdCheckOut(ApiModel):
    """Where the student's check stands.

    ``none``: no card sent yet. ``rejected``: ``reason`` is a code and
    ``message`` says, in words, what to do differently.
    """

    status: IdCheckStatus | Literal["none"]
    kind: IdCardKind | None = None
    reason: str | None = None
    message: str | None = None
    submitted_at: datetime | None = None
    decided_at: datetime | None = None


class StudentRecordOut(ApiModel):
    """What the student's approved card says (owner's admin role only)."""

    user_id: uuid.UUID
    kind: IdCardKind
    name: str | None
    father_name: str | None
    roll_number: str | None
    course: str | None
    branch: str | None
    date_of_birth: str | None
    date_of_birth_from_card: bool
    mobile: str | None
    father_mobile: str | None
    valid_until: str | None
    verified_at: datetime
