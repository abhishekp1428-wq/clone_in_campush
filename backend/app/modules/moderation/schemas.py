"""Report DTOs (R1)."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import ReportReason


class ReportCreate(ApiModel):
    """A report about a person (``profile``: their profile id) or about a Duo the
    student is in (``duo``: the Duo's id; it's about the other person there).
    What they write goes to moderators only."""

    subject_type: Literal["profile", "duo"]
    subject_id: uuid.UUID
    reason: ReportReason
    detail: str = Field(default="", max_length=300)
