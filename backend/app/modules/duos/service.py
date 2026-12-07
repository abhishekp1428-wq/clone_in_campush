"""A Duo as its members use it: the snapshot (DU1), seen (DU2) and mute (DU3).

Only the Duo's two people can reach it, and only while they can interact:

- anyone else, or an id that doesn't exist: 404 ``duo_not_found`` (whether a
  Duo exists is nobody else's business);
- the Duo ended (unmatched, blocked, banned): 410 ``duo_ended``, with no reason
  (a blocked student only learns that it ended);
- the partner is suspended: 404, as if they had never been there, until the
  suspension is lifted.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import FieldCipher
from app.core.errors import AppError, gone, not_found
from app.core.rate_limit import Limit
from app.db.enums import MatchStatus
from app.db.models import DuoMember, Match
from app.infra.outbox import emit
from app.modules.activities import summary as activity_summary
from app.modules.chat.summary import summaries
from app.modules.discovery.service import Viewer, cards, partner_rows, traits_of
from app.modules.discovery.shared_context import shared_signals
from app.modules.duos import after_dark, lifecycle, moments, names
from app.modules.duos.schemas import (
    AfterDarkOut,
    DuoMemberState,
    DuoSeen,
    DuoSnapshot,
    SharedMomentOut,
    SharedMomentsPage,
)
from app.modules.media.service import MediaUrls
from app.modules.moderation.policy import can_interact

# The app sends "seen" at most every few seconds per Duo; this only bounds abuse.
SEEN_LIMIT = Limit("duo-seen", max_hits=240, window_seconds=60)
# Mute is a switch a person flips now and then.
SETTINGS_LIMIT = Limit("duo-settings", max_hits=60, window_seconds=60)
# After dark too, but each change tells the other phone (which re-reads the Duo and its
# runs): flipping it fast would flood them, so it has a smaller allowance of its own.
AFTER_DARK_LIMIT = Limit("duo-after-dark", max_hits=10, window_seconds=60)


def duo_not_found() -> AppError:
    return not_found("duo_not_found", "That Duo isn't available.")


async def member_duo(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, *, lock: bool = False
) -> tuple[Match, uuid.UUID]:
    """The Duo and the partner, if the viewer is a member and it's open to them."""
    query = select(Match).where(
        Match.id == duo_id,
        or_(Match.user_low_id == viewer_id, Match.user_high_id == viewer_id),
    )
    match = await db.scalar(query.with_for_update() if lock else query)
    if match is None:
        raise duo_not_found()
    if match.status is MatchStatus.ENDED:
        raise gone("duo_ended", "This Duo has ended.")
    partner = lifecycle.partner_of(match, viewer_id)
    if not await can_interact(db, viewer_id, partner):
        raise duo_not_found()
    return match, partner


async def snapshot(
    db: AsyncSession, urls: MediaUrls, cipher: FieldCipher, viewer: Viewer, duo_id: uuid.UUID
) -> DuoSnapshot:
    match, partner = await member_duo(db, viewer.user_id, duo_id)
    rows = await partner_rows(db, viewer.user_id, [partner])
    if not rows:
        raise duo_not_found()
    traits = await traits_of(db, rows)
    built = await cards(
        db, urls, viewer.college, [(partner, shared_signals(viewer.traits, traits[partner]))]
    )
    if not built:
        raise duo_not_found()
    member = await db.get(DuoMember, (match.id, viewer.user_id))
    conversation = (await summaries(db, cipher, viewer.user_id, [match]))[match.id]
    return DuoSnapshot(
        id=match.id,
        created_at=match.created_at,
        version=match.version,
        partner=built[0],
        me=DuoMemberState.of(member),
        conversation=conversation,
        activity=(await activity_summary.summaries(db, [match]))[match.id],
        games=await activity_summary.games(db, match.id, viewer.user_id),
        saved_plan_run_id=await activity_summary.saved_plan(db, match.id),
        after_dark=await after_dark_of(db, match, viewer.user_id),
        name=await names.name_of(db, match, viewer.user_id),
    )


async def _update_member(
    db: AsyncSession, match_id: uuid.UUID, user_id: uuid.UUID, values: dict[str, Any]
) -> DuoMemberState:
    member = await db.scalar(
        insert(DuoMember)
        .values(match_id=match_id, user_id=user_id, **({"muted": False} | values))
        .on_conflict_do_update(index_elements=[DuoMember.match_id, DuoMember.user_id], set_=values)
        .returning(DuoMember)
    )
    await db.commit()
    return DuoMemberState.of(member)


async def mark_seen(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, seen: DuoSeen
) -> DuoMemberState:
    """Stamps what the student has seen with the server's clock, never the device's."""
    match, _partner = await member_duo(db, viewer_id, duo_id)
    now = datetime.now(UTC)
    values: dict[str, Any] = {}
    if seen.duo:
        values["last_seen_at"] = now
    if seen.moments:
        values["moments_seen_at"] = now
    return await _update_member(db, match.id, viewer_id, values)


async def set_muted(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, muted: bool
) -> DuoMemberState:
    match, _partner = await member_duo(db, viewer_id, duo_id)
    return await _update_member(db, match.id, viewer_id, {"muted": muted})


async def after_dark_of(db: AsyncSession, match: Match, viewer_id: uuid.UUID) -> AfterDarkOut:
    switches = await after_dark.on_for(db, match.id)
    partner = lifecycle.partner_of(match, viewer_id)
    return AfterDarkOut(mine=switches.get(viewer_id, False), theirs=switches.get(partner, False))


async def set_after_dark(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, on: bool
) -> AfterDarkOut:
    """The student's own After dark switch. A change is the Duo's (the other member
    sees the hint, and the shelf may appear or go for both), so it takes the Duo's
    lock, moves its version and tells both phones, in one transaction."""
    match, _partner = await member_duo(db, viewer_id, duo_id, lock=True)
    current = (await after_dark.on_for(db, match.id)).get(viewer_id, False)
    if current != on:
        await db.execute(
            insert(DuoMember)
            .values(match_id=match.id, user_id=viewer_id, muted=False, after_dark=on)
            .on_conflict_do_update(
                index_elements=[DuoMember.match_id, DuoMember.user_id], set_={"after_dark": on}
            )
        )
        match.version += 1
        emit(db, after_dark.DUO_AFTER_DARK, {"duoId": str(match.id)})
    await db.commit()
    return await after_dark_of(db, match, viewer_id)


async def moments_page(
    db: AsyncSession,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    *,
    before: datetime | None,
    before_id: uuid.UUID | None,
    limit: int,
) -> SharedMomentsPage:
    """The Duo's shared moments, newest first (DU4).

    Membership is checked the same way as every other Duo read, so a moment is
    only ever visible to the two people who made it.
    """
    match, _partner = await member_duo(db, viewer_id, duo_id)
    page = await moments.timeline(
        db,
        match.id,
        before=before,
        before_id=before_id,
        limit=limit,
        hidden_kinds=await after_dark.hidden_moments(db, match.id),
    )
    last = page.items[-1] if page.has_more and page.items else None
    return SharedMomentsPage(
        items=[SharedMomentOut.of(moment) for moment in page.items],
        next_before=last.created_at if last else None,
        next_before_id=last.id if last else None,
    )
