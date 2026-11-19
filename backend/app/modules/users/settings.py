"""The student's settings on the server (``GET`` / ``PATCH /v1/me/settings``).

Phase 13 moves read receipts here, because they decide what the *other* person
is told. The other settings (notifications, appearance, incognito) follow in
Phase 18. A student without a row has the defaults.
"""

from __future__ import annotations

import uuid
from typing import Literal

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.schemas import ApiModel
from app.db.models import UserSettings

log = get_logger(__name__)

# What the app offers. Any other text used to be stored as given, and anything
# longer than the column's 20 characters answered 500 (SET-001).
Appearance = Literal["system", "light", "dark"]


def _appearance(stored: str) -> Appearance:
    """A stored value, read back; one written before the rule reads as the default."""
    if stored == "light":
        return "light"
    if stored == "dark":
        return "dark"
    return "system"


class SettingsOut(ApiModel):
    read_receipts: bool
    appearance: Appearance
    incognito: bool
    notify_new_matches: bool
    notify_likes: bool
    notify_messages: bool
    notify_invitations: bool
    notify_moments: bool
    notify_new_people: bool
    version: int


class SettingsPatch(ApiModel):
    read_receipts: bool | None = None
    appearance: Appearance | None = None
    incognito: bool | None = None
    notify_new_matches: bool | None = None
    notify_likes: bool | None = None
    notify_messages: bool | None = None
    notify_invitations: bool | None = None
    notify_moments: bool | None = None
    notify_new_people: bool | None = None


async def read_settings(db: AsyncSession, user_id: uuid.UUID) -> SettingsOut:
    stored = await db.get(UserSettings, user_id)
    if stored:
        return SettingsOut(
            read_receipts=stored.read_receipts,
            appearance=_appearance(stored.appearance),
            incognito=stored.incognito,
            notify_new_matches=stored.notify_new_matches,
            notify_likes=stored.notify_likes,
            notify_messages=stored.notify_messages,
            notify_invitations=stored.notify_invitations,
            notify_moments=stored.notify_moments,
            notify_new_people=stored.notify_new_people,
            version=stored.version,
        )
    # No row yet: these are the defaults a student starts with. A *failed* read
    # must not land here — reporting `incognito: false` for someone who turned
    # it on would show them the switch in the wrong position, and the next save
    # would turn their own privacy off.
    return SettingsOut(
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


async def update_settings(
    db: AsyncSession, user_id: uuid.UUID, patch: SettingsPatch
) -> SettingsOut:
    values = patch.model_dump(exclude_none=True)
    if values:
        values_with_inc = {**values, "version": UserSettings.version + 1}
        await db.execute(
            insert(UserSettings)
            .values(user_id=user_id, **values)
            .on_conflict_do_update(
                index_elements=[UserSettings.user_id],
                set_=values_with_inc,
            )
        )
        await db.commit()
    return await read_settings(db, user_id)
