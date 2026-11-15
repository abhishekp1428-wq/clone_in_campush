"""Who may interact with whom: one rule for every module (Phase 0 BR-30).

Two students can interact when they are at the same college, both accounts are
active, and neither has blocked the other. Discover, likes, matches and Duos
all use this rule: in SQL through ``account_usable`` and
``not_blocked_between``, or directly through ``can_interact``. A suspended,
banned or deleted student simply disappears; a block works in both directions,
and the blocked student is never told.

The campus is part of the rule, not a filter each caller remembers to apply.
Every caller today does establish it first — a Duo's two people matched through
Discover, a game invite answers a post from the viewer's own feed — so this
changes nothing about what the app does. It is here so the next caller cannot
get it wrong, which is how ``/v1/profiles/{username}`` came to hand out whole
profiles from other colleges while Discover looked perfectly scoped.
"""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnElement, SQLColumnExpression, and_, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import UserStatus
from app.db.models import Block, CollegeMembership, User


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


def _campus_of(user_id: uuid.UUID) -> SQLColumnExpression[uuid.UUID]:
    return (
        select(CollegeMembership.college_id)
        .where(CollegeMembership.user_id == user_id)
        .scalar_subquery()
    )


def at_the_same_college(a: uuid.UUID, b: uuid.UUID) -> ColumnElement[bool]:
    """Both are members of one college, and it is the same one.

    A student with no membership matches nobody: the comparison is NULL, which
    is not true, which is the answer wanted — somebody the server cannot place
    at a campus is not somebody another student should be reaching.
    """
    return _campus_of(a) == _campus_of(b)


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
                at_the_same_college(a, b),
            )
        )
    )
    return bool(usable)
