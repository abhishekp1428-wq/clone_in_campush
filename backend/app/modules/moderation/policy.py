"""Who may interact with whom: one rule for every module (Phase 0 BR-30).

Two students can interact when both accounts are active and neither has blocked
the other. Discover, likes, matches and Duos all use this rule: in SQL through
``account_usable`` and ``not_blocked_between``, or directly through
``can_interact``. A suspended, banned or deleted student simply disappears; a
block works in both directions, and the blocked student is never told.
"""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnElement, SQLColumnExpression, and_, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import UserStatus
from app.db.models import Block, User


def account_usable() -> ColumnElement[bool]:
    """``users`` rows that may appear to, and act towards, other students."""
    return User.status == UserStatus.ACTIVE


def not_blocked_between(
    viewer_id: uuid.UUID, other: SQLColumnExpression[uuid.UUID] | uuid.UUID
) -> ColumnElement[bool]:
    """Neither ``viewer_id`` nor ``other`` (a column or an id) has blocked the other."""
    return ~exists().where(
        or_(
            and_(Block.blocker_id == viewer_id, Block.blocked_id == other),
            and_(Block.blocker_id == other, Block.blocked_id == viewer_id),
        )
    )


async def can_interact(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> bool:
    """Whether ``a`` and ``b`` may see and reach each other right now."""
    if a == b:
        return False
    usable = await db.scalar(
        select(
            and_(
                exists().where(User.id == a, account_usable()),
                exists().where(User.id == b, account_usable()),
                not_blocked_between(a, b),
            )
        )
    )
    return bool(usable)
