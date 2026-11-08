"""Extra swaps a student earns, on top of their plan's.

They land in ``users.bonus_swaps``, never expire, and are spent only after the
plan's own swaps for the period have run out (``service.like``). Each grant is
a row in ``swap_bonuses`` first: its unique key is what pays a reason out once
per student (and an invite once per friend), however often the event behind it
is repeated or retried.

This module imports models only, so the places that award a bonus (the ID check,
sign-up) can use it without pulling in the likes service.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import SwapBonusReason
from app.db.models import SwapBonus, User

# An approved college ID: the student is who they say, and the campus is safer.
ID_VERIFIED_BONUS = 2
# Each side of an invite: the friend who brought them, and the new student.
INVITE_BONUS = 3


async def grant(
    db: AsyncSession,
    user_id: uuid.UUID,
    reason: SwapBonusReason,
    amount: int,
    *,
    source_user_id: uuid.UUID | None = None,
    ref: str = "",
    at: datetime | None = None,
) -> bool:
    """Adds `amount` bonus swaps for `reason` and `ref`, unless given already.

    `ref` is what makes a grant distinct within its reason: the other student
    for an invite, the day for a streak, nothing for a once-ever bonus. True
    when this call gave them. The caller commits, so the bonus lands with the
    decision that earned it or not at all. `at` is when it was earned, for a
    caller counting on its own clock (the streak's monthly limit).
    """
    values: dict[str, object] = {
        "user_id": user_id,
        "reason": reason,
        "source_user_id": source_user_id,
        "ref": ref,
        "amount": amount,
    }
    if at is not None:
        values["created_at"] = at
    recorded = (
        await db.execute(
            insert(SwapBonus)
            .values(**values)
            .on_conflict_do_nothing(constraint="uq_swap_bonuses_user_id_reason_ref")
            .returning(SwapBonus.id)
        )
    ).first()
    if recorded is None:
        return False
    await db.execute(
        update(User).where(User.id == user_id).values(bonus_swaps=User.bonus_swaps + amount)
    )
    return True
