"""The only place a Duo starts or ends.

A Duo *is* its match (``matches``). It starts in the like transaction that makes
the match (``started``) and ends by an unmatch, a block or a ban (``end``). Both
bump the Duo's ``version`` and write an outbox event in the same transaction,
which the realtime gateway turns into ``match:new`` / ``duo:ended``. Events carry
ids only: why a Duo ended stays on the server (a blocked student is only ever
told that it ended).

This module imports nothing from other feature modules, so discovery (blocks),
likes (matches) and moderation (bans) can all call it.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import MatchEndReason, MatchStatus
from app.db.models import DuoMember, DuoName, DuoNameProposal, Match
from app.infra.outbox import emit

MATCH_CREATED = "match.created"
DUO_ENDED = "duo.ended"
# The Duo's name, a name proposal or a member's board switch changed (app.modules.duos.names).
DUO_NAMED = "duo.named"


def members(match: Match) -> tuple[uuid.UUID, uuid.UUID]:
    return match.user_low_id, match.user_high_id


def partner_of(match: Match, user_id: uuid.UUID) -> uuid.UUID:
    return match.user_high_id if match.user_low_id == user_id else match.user_low_id


def _ids(match: Match) -> list[str]:
    return [str(user_id) for user_id in members(match)]


async def started(db: AsyncSession, match: Match, *, liked_by: uuid.UUID) -> None:
    """A match was just made (or made again after a block was lifted): each person
    gets fresh Duo state, and the other one hears about it. After dark starts off
    for both every time: consent is given in this Duo, never carried over from an
    earlier one (so its old After dark games stay hidden until both switch it on)."""
    for user_id in members(match):
        await db.execute(
            insert(DuoMember)
            .values(match_id=match.id, user_id=user_id, muted=False, after_dark=False)
            .on_conflict_do_update(
                index_elements=[DuoMember.match_id, DuoMember.user_id],
                set_={
                    "last_seen_at": None,
                    "moments_seen_at": None,
                    "muted": False,
                    "after_dark": False,
                },
            )
        )
    emit(
        db,
        MATCH_CREATED,
        {"duoId": str(match.id), "members": _ids(match), "likedBy": str(liked_by)},
    )


async def end(
    db: AsyncSession, match: Match, reason: MatchEndReason, ended_by: uuid.UUID | None
) -> bool:
    """Ends the Duo for both, if it's still active. The caller holds the row's lock
    and commits. Returns whether it ended now."""
    if match.status is not MatchStatus.ACTIVE:
        return False
    match.status = MatchStatus.ENDED
    match.ended_at = datetime.now(UTC)
    match.end_reason = reason
    match.ended_by_id = ended_by
    match.version += 1
    # Its name goes back to the campus (and off the board) with it.
    await db.execute(delete(DuoName).where(DuoName.match_id == match.id))
    await db.execute(delete(DuoNameProposal).where(DuoNameProposal.match_id == match.id))
    emit(db, DUO_ENDED, {"duoId": str(match.id), "members": _ids(match)})
    return True


async def end_all_of(db: AsyncSession, user_id: uuid.UUID, reason: MatchEndReason) -> int:
    """Ends every active Duo ``user_id`` is in (a ban). Returns how many."""
    active = (
        await db.scalars(
            select(Match)
            .where(
                Match.status == MatchStatus.ACTIVE,
                or_(Match.user_low_id == user_id, Match.user_high_id == user_id),
            )
            .order_by(Match.id)
            .with_for_update()
        )
    ).all()
    ended = 0
    for match in active:
        if await end(db, match, reason, None):
            ended += 1
    return ended
