"""After dark: the games a Duo sees only while both members have switched it on.

Each member has their own switch (``duo_members.after_dark``); a member with no
row yet counts as off. The shelf is on for the Duo only while both are on, and
either member switching off hides it from both (spec decisions 5 and 8).

**The one rule, applied everywhere:**

- a member-facing **write** to an After dark kind (start, answer, reveal, next
  round, end, an invitation, a live game command) raises ``after_dark_off``
  unless :func:`both_on`, before anything is spent, stored or sent;
- a member-facing **read** leaves After dark out unless :func:`both_on`: the run
  list and a run by id, the run count and "played" on the Duo and Matches, the
  moments and Kept, pending invitations, realtime ``activity:*`` events and the
  game named in presence;
- nothing is deleted when it's switched off, and housekeeping (the two-week
  idle sweep, invitation expiry) isn't member-facing, so it carries on.

Anything new that shows a run joins this list and gets its test in
``tests/after_dark``.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Final

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, conflict
from app.db.enums import ActivityKind, MomentKind
from app.db.models import DuoMember

AFTER_DARK_KINDS: Final = frozenset(
    {
        ActivityKind.WHO_MORE_LIKELY_AFTER_DARK,
        ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK,
        ActivityKind.TRUTH_OR_DARE,
        ActivityKind.EGG_RACE,
        ActivityKind.SWIM_TEAM,
    }
)
AFTER_DARK_MOMENTS: Final = frozenset(MomentKind(kind.value) for kind in AFTER_DARK_KINDS)

# The outbox topic for a switch changing. Its payload is the Duo's id only.
DUO_AFTER_DARK: Final = "duo.after_dark"


def after_dark_off() -> AppError:
    return conflict("after_dark_off", "After dark is off in this Duo.")


async def on_for(db: AsyncSession, match_id: uuid.UUID) -> dict[uuid.UUID, bool]:
    """Each member's own switch, for the members that have a row."""
    rows = await db.execute(
        select(DuoMember.user_id, DuoMember.after_dark).where(DuoMember.match_id == match_id)
    )
    return {user_id: on for user_id, on in rows.tuples().all()}


async def both_on_many(db: AsyncSession, match_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    """Of these Duos, the ones where both members have it on. One query."""
    if not match_ids:
        return set()
    rows = await db.scalars(
        select(DuoMember.match_id)
        .where(DuoMember.match_id.in_(match_ids), DuoMember.after_dark.is_(True))
        .group_by(DuoMember.match_id)
        .having(func.count() == 2)
    )
    return set(rows.all())


async def both_on(db: AsyncSession, match_id: uuid.UUID) -> bool:
    return match_id in await both_on_many(db, [match_id])


async def refuse_if_off(db: AsyncSession, match_id: uuid.UUID, kind: ActivityKind) -> None:
    """Raises ``after_dark_off`` for an After dark kind unless both have it on."""
    if kind in AFTER_DARK_KINDS and not await both_on(db, match_id):
        raise after_dark_off()


async def hidden_kinds(db: AsyncSession, match_id: uuid.UUID) -> frozenset[ActivityKind]:
    """The kinds a read must leave out for this Duo right now."""
    return frozenset() if await both_on(db, match_id) else AFTER_DARK_KINDS


async def hidden_moments(db: AsyncSession, match_id: uuid.UUID) -> frozenset[MomentKind]:
    return frozenset() if await both_on(db, match_id) else AFTER_DARK_MOMENTS
