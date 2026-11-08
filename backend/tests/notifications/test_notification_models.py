"""Tests for notification and settings models (Phase 18)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from app.db.enums import NotificationKind
from app.modules.notifications.schemas import NotificationOut
from app.modules.users.settings import SettingsOut, SettingsPatch


def test_settings_out_defaults() -> None:
    settings = SettingsOut(
        read_receipts=True,
        appearance="system",
        incognito=False,
        notify_new_matches=True,
        notify_likes=True,
        notify_messages=True,
        notify_invitations=True,
        notify_moments=True,
        notify_new_people=True,
        version=1,
    )
    assert settings.appearance == "system"
    assert settings.incognito is False
    assert settings.version == 1
    # Check camelCase serialization for frontend
    dump = settings.model_dump(by_alias=True)
    assert dump["notifyNewMatches"] is True
    assert dump["readReceipts"] is True


def test_settings_patch_optional_fields() -> None:
    patch = SettingsPatch(incognito=True, appearance="dark")
    dump = patch.model_dump(exclude_none=True)
    assert dump == {"incognito": True, "appearance": "dark"}


def test_notification_out_serialization() -> None:
    notif = NotificationOut(
        id=uuid.uuid4(),
        kind=NotificationKind.MESSAGE,
        source_id="duo-123",
        title="New message",
        body="Hey there!",
        collapsed_count=1,
        read=False,
        created_at=datetime.now(UTC),
    )
    dump = notif.model_dump(by_alias=True)
    assert dump["kind"] == "message"
    assert dump["sourceId"] == "duo-123"
    assert dump["collapsedCount"] == 1
    assert dump["read"] is False
