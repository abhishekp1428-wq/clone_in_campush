"""Confession DTOs (CF1 to CF4).

Identity is strictly anonymous (D7): no author user_id or profile link is ever
included in student-facing responses.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel

ConfessionSort = Literal["latest", "loved", "mine"]


class ConfessionCreateIn(ApiModel):
    text: str = Field(min_length=1, max_length=500)


class ConfessionOut(ApiModel):
    id: uuid.UUID
    text: str
    created_at: datetime
    loves: int
    loved_by_me: bool
    mine: bool
    # Anonymous handle for UI compatibility (D7: no student identity revealed)
    username: str = "student"


class ConfessionsListOut(ApiModel):
    items: list[ConfessionOut]
    cursor: str | None = None
    has_more: bool = False


class LoveResponse(ApiModel):
    loves: int
    loved_by_me: bool


class ConfessionReportIn(ApiModel):
    reason: Literal["names_someone", "harassment", "fake_or_spam", "other"] = "names_someone"
    detail: str | None = Field(default=None, max_length=300)
