"""In-app notification DTOs (Phase 18, N1 and N2)."""

from __future__ import annotations

import uuid
from datetime import datetime

from app.core.schemas import ApiModel
from app.db.enums import NotificationKind


class NotificationOut(ApiModel):
    id: uuid.UUID
    kind: NotificationKind
    source_id: str
    title: str
    body: str
    collapsed_count: int
    read: bool
    created_at: datetime


class NotificationsListOut(ApiModel):
    items: list[NotificationOut]
    unread_count: int


class UnreadCountOut(ApiModel):
    unread_count: int
