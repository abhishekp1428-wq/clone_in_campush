"""Private preferences: a student's red flags.

One of the two modules allowed to touch ``private`` tables (a test enforces
the allow-list). Red flags are only ever returned to their owner, through
``PrivatePreferencesResponse``; nothing here is reachable from public or
matching code paths. A red flag in the student's own words is stored
encrypted and bound to its owner.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import FieldCipher
from app.db.models import PrivateRedFlag
from app.modules.profiles.catalog import RED_FLAG_IDS
from app.modules.profiles.rules import RedFlags

PURPOSE = "red_flag"


@dataclass(frozen=True)
class StoredRedFlags:
    ids: list[str]
    custom: str


async def replace_red_flags(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID, red_flags: RedFlags
) -> None:
    """Replaces the student's red flags (caller commits)."""
    await db.execute(delete(PrivateRedFlag).where(PrivateRedFlag.user_id == user_id))
    for red_flag_id in red_flags.ids:
        db.add(PrivateRedFlag(user_id=user_id, red_flag_id=red_flag_id))
    if red_flags.custom:
        db.add(
            PrivateRedFlag(
                user_id=user_id,
                custom_text_encrypted=cipher.encrypt(
                    red_flags.custom, purpose=PURPOSE, owner=str(user_id)
                ),
            )
        )


async def read_red_flags(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID
) -> StoredRedFlags:
    rows = (
        await db.scalars(
            select(PrivateRedFlag)
            .where(PrivateRedFlag.user_id == user_id)
            .order_by(PrivateRedFlag.created_at, PrivateRedFlag.id)
        )
    ).all()
    # Catalogue order (as the app lists them): rows written together share a timestamp.
    chosen = {row.red_flag_id for row in rows if row.red_flag_id}
    ids: list[str] = [red_flag for red_flag in RED_FLAG_IDS if red_flag in chosen]
    custom = next(
        (
            cipher.decrypt(row.custom_text_encrypted, purpose=PURPOSE, owner=str(user_id))
            for row in rows
            if row.custom_text_encrypted is not None
        ),
        "",
    )
    return StoredRedFlags(ids=ids, custom=custom)
