"""The student's settings on the server (``GET`` / ``PATCH /v1/me/settings``).

Phase 13 moves read receipts here, because they decide what the *other* person
is told. The other settings (notifications, appearance, incognito) follow in
Phase 18. A student without a row has the defaults.
"""

from __future__ import annotations

import uuid

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.schemas import ApiModel
from app.db.models import UserSettings


class SettingsOut(ApiModel):
    # Reciprocal (decision D4): off means neither sending nor seeing read receipts.
    read_receipts: bool


class SettingsPatch(ApiModel):
    read_receipts: bool | None = None


async def read_settings(db: AsyncSession, user_id: uuid.UUID) -> SettingsOut:
    stored = await db.get(UserSettings, user_id)
    return SettingsOut(read_receipts=stored.read_receipts if stored else True)


async def update_settings(
    db: AsyncSession, user_id: uuid.UUID, patch: SettingsPatch
) -> SettingsOut:
    values = patch.model_dump(exclude_none=True)
    if values:
        await db.execute(
            insert(UserSettings)
            .values(user_id=user_id, **values)
            .on_conflict_do_update(index_elements=[UserSettings.user_id], set_=values)
        )
        await db.commit()
    return await read_settings(db, user_id)
