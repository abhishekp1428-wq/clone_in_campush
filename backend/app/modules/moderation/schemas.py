"""Report DTOs (R1)."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import ReportReason


class ReportCreate(ApiModel):
    """A report about a person (``profile``: their profile id), about a Duo the
    student is in (``duo``: the Duo's id; it's about the other person there), or
    about a message the other person sent in one of their Duos (``message``: its
    id; it disappears for the reporter), or about a post in the Campus feed
    (``post``: its id; its author disappears from the reporter's feed). What
    they write goes to moderators only."""

    subject_type: Literal["profile", "duo", "message", "post", "duo_name"]
    subject_id: uuid.UUID
    reason: ReportReason
    detail: str = Field(default="", max_length=300)
