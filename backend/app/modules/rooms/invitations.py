"""Invitations to a room (DU4, DU5), optionally to an activity in it.

- At most one pending invitation per Duo and room (a partial unique index).
  Inviting again to a room you already invited them to returns that
  invitation (in ``games``, to another game, it moves to that game and its
  time starts again); if they invited you there first, you're told (409
  ``invitation_waiting``), so two invitations never cross.
- Only the invited member answers: join (accepted) or later (declined). An
  answer after the invitation expired is 410 ``invitation_expired``.
- The sender sees "sent" until the other member has seen it, then "pending".
- They expire after 24 hours. The housekeeping job (``expire_due``) marks them
  and tells both members; until it runs, a pending invitation past its time
  already reads as expired.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import conflict, gone, not_found, unprocessable
from app.core.rate_limit import Limit
from app.db.enums import ActivityKind, DuoRoom, InvitationStatus
from app.db.models import DuoInvitation
from app.infra.outbox import emit
from app.modules.duos import after_dark
from app.modules.duos.service import member_duo
from app.modules.likes import allowances
from app.modules.rooms.schemas import InvitationCreate, InvitationOut, InvitationView

INVITATION_CHANGED = "invitation.changed"
TTL: Final = timedelta(hours=24)
RECENT: Final = 20

INVITE_LIMIT = Limit("duo-invite", max_hits=20, window_seconds=60)
RESPOND_LIMIT = Limit("duo-invite-answer", max_hits=60, window_seconds=60)

# Which room each activity is in (the app's config/activities.ts; a test compares them).
ACTIVITY_ROOM: Final[dict[ActivityKind, DuoRoom]] = {
    ActivityKind.THIS_OR_THAT: DuoRoom.GAMES,
    ActivityKind.WOULD_YOU_RATHER: DuoRoom.GAMES,
    ActivityKind.TWO_TRUTHS: DuoRoom.GAMES,
    ActivityKind.GUESS_ME: DuoRoom.GAMES,
    ActivityKind.OUR_QUESTIONS: DuoRoom.QUESTIONS,
    ActivityKind.FIRST_HANGOUT: DuoRoom.HANGOUT,
    ActivityKind.CAMPUS_BINGO: DuoRoom.CAMPUS,
    ActivityKind.CAMPUS_MEMORY: DuoRoom.CAMPUS,
    ActivityKind.SONG_SWAP: DuoRoom.MUSIC,
    ActivityKind.MOVIE_PICK: DuoRoom.MOVIE,
    ActivityKind.WHO_MORE_LIKELY: DuoRoom.GAMES,
    ActivityKind.NEVER_HAVE_I_EVER: DuoRoom.GAMES,
    ActivityKind.STONE_PAPER_SCISSORS: DuoRoom.GAMES,
    ActivityKind.NAME_PLACE_ANIMAL_THING: DuoRoom.GAMES,
    ActivityKind.BOOK_CRICKET: DuoRoom.GAMES,
    ActivityKind.TIC_TAC_TOE: DuoRoom.GAMES,
    ActivityKind.DOTS_AND_BOXES: DuoRoom.GAMES,
    ActivityKind.DROP_FOUR: DuoRoom.GAMES,
    ActivityKind.PETALS: DuoRoom.GAMES,
    ActivityKind.ROUGH_SKETCH: DuoRoom.GAMES,
    ActivityKind.WHO_MORE_LIKELY_AFTER_DARK: DuoRoom.GAMES,
    ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK: DuoRoom.GAMES,
    ActivityKind.TRUTH_OR_DARE: DuoRoom.GAMES,
    ActivityKind.EGG_RACE: DuoRoom.GAMES,
    ActivityKind.SWIM_TEAM: DuoRoom.GAMES,
    ActivityKind.CHESS: DuoRoom.GAMES,
    ActivityKind.LUDO: DuoRoom.GAMES,
    ActivityKind.QUIZ_BATTLE: DuoRoom.GAMES,
    ActivityKind.WORD_BATTLE: DuoRoom.GAMES,
}


ANSWERED: Final[dict[InvitationStatus, InvitationView]] = {
    InvitationStatus.ACCEPTED: "accepted",
    InvitationStatus.DECLINED: "declined",
    InvitationStatus.EXPIRED: "expired",
    InvitationStatus.PENDING: "pending",
}


def invitation_not_found() -> Exception:
    return not_found("invitation_not_found", "That invitation isn't available.")


def view(
    invitation: DuoInvitation, viewer: uuid.UUID, now: datetime | None = None
) -> InvitationOut:
    moment = now or datetime.now(UTC)
    mine = invitation.from_user_id == viewer
    status: InvitationView
    if invitation.status is InvitationStatus.PENDING and invitation.expires_at <= moment:
        status = "expired"
    elif invitation.status is InvitationStatus.PENDING:
        status = "sent" if mine and invitation.seen_at is None else "pending"
    else:
        status = ANSWERED[invitation.status]
    return InvitationOut(
        id=invitation.id,
        sender="me" if mine else "them",
        room=invitation.room,
        activity=invitation.activity,
        status=status,
        created_at=invitation.created_at,
        responded_at=invitation.responded_at,
        expires_at=invitation.expires_at,
    )


def _changed(db: AsyncSession, invitation: DuoInvitation, change: str) -> None:
    emit(
        db,
        INVITATION_CHANGED,
        {
            "duoId": str(invitation.match_id),
            "invitationId": str(invitation.id),
            "change": change,
        },
    )


async def expire_due(
    db: AsyncSession, match_id: uuid.UUID | None = None, now: datetime | None = None
) -> int:
    """Marks pending invitations past their time as expired (one Duo, or all) and
    tells both members. The caller commits. Returns how many."""
    moment = now or datetime.now(UTC)
    query = (
        update(DuoInvitation)
        .where(
            DuoInvitation.status == InvitationStatus.PENDING,
            DuoInvitation.expires_at <= moment,
        )
        .values(status=InvitationStatus.EXPIRED)
        .returning(DuoInvitation.id, DuoInvitation.match_id)
    )
    if match_id is not None:
        query = query.where(DuoInvitation.match_id == match_id)
    expired = (await db.execute(query)).tuples().all()
    for invitation_id, duo_id in expired:
        emit(
            db,
            INVITATION_CHANGED,
            {"duoId": str(duo_id), "invitationId": str(invitation_id), "change": "updated"},
        )
    return len(expired)


async def recent(db: AsyncSession, match_id: uuid.UUID) -> list[DuoInvitation]:
    """Pending invitations, and the latest others (newest first); an After dark
    game's only while both members have it on."""
    query = select(DuoInvitation).where(DuoInvitation.match_id == match_id)
    hidden = await after_dark.hidden_kinds(db, match_id)
    if hidden:
        query = query.where(
            DuoInvitation.activity.is_(None) | DuoInvitation.activity.not_in(hidden)
        )
    return list(
        (
            await db.scalars(
                query.order_by(DuoInvitation.created_at.desc(), DuoInvitation.id).limit(RECENT)
            )
        ).all()
    )


async def send(
    db: AsyncSession, viewer: uuid.UUID, duo_id: uuid.UUID, body: InvitationCreate
) -> tuple[InvitationOut, bool]:
    """The invitation (True: sent now; False: the one already pending)."""
    # An activity in no room (left out of the map) is in the wrong room too.
    if body.activity is not None and ACTIVITY_ROOM.get(body.activity) is not body.room:
        raise unprocessable(
            "invitation_invalid", "That activity is in another room.", {"activity": "wrong_room"}
        )
    match, _partner = await member_duo(db, viewer, duo_id, lock=True)
    if body.activity is not None:
        await after_dark.refuse_if_off(db, match.id, body.activity)
    now = datetime.now(UTC)
    await expire_due(db, match.id, now)
    await allowances.spend(db, viewer, "feature_use", now)
    # Under the row lock ``respond`` takes: a Join landing first leaves nothing pending
    # here (Postgres re-checks the status after the wait), so an accepted invitation
    # is never moved to another game.
    pending = await db.scalar(
        select(DuoInvitation)
        .where(
            DuoInvitation.match_id == match.id,
            DuoInvitation.room == body.room,
            DuoInvitation.status == InvitationStatus.PENDING,
        )
        .with_for_update()
    )
    if pending is not None and pending.activity in await after_dark.hidden_kinds(db, match.id):
        # A hidden After dark invitation (either member switched it off): neither of
        # them can see or answer it, so it can't hold the room. It lapses, as an old
        # one would, rather than refusing a new invitation over something unseen.
        pending.status = InvitationStatus.EXPIRED
        _changed(db, pending, "updated")
        pending = None
    if pending is not None:
        if pending.from_user_id != viewer:
            await db.commit()
            raise conflict("invitation_waiting", "They've already invited you there.")
        if body.room is DuoRoom.GAMES and body.activity != pending.activity:
            # Their own invitation to another game: it moves to that game and starts afresh.
            pending.activity = body.activity
            pending.created_at = now
            pending.expires_at = now + TTL
            pending.seen_at = None
            _changed(db, pending, "updated")
        await db.commit()
        return view(pending, viewer, now), False
    invitation = DuoInvitation(
        id=uuid.uuid4(),
        match_id=match.id,
        from_user_id=viewer,
        room=body.room,
        activity=body.activity,
        status=InvitationStatus.PENDING,
        expires_at=now + TTL,
        created_at=now,
    )
    db.add(invitation)
    await db.flush()
    _changed(db, invitation, "new")
    await db.commit()
    return view(invitation, viewer, now), True


async def _theirs(
    db: AsyncSession, viewer: uuid.UUID, duo_id: uuid.UUID, invitation_id: uuid.UUID
) -> DuoInvitation:
    match, _partner = await member_duo(db, viewer, duo_id)
    invitation = await db.scalar(
        select(DuoInvitation)
        .where(DuoInvitation.id == invitation_id, DuoInvitation.match_id == match.id)
        .with_for_update()
    )
    if invitation is None:
        raise invitation_not_found()
    if invitation.activity is not None:
        await after_dark.refuse_if_off(db, match.id, invitation.activity)
    if invitation.from_user_id == viewer:
        raise conflict("own_invitation", "That invitation is yours: the other person answers it.")
    return invitation


async def respond(
    db: AsyncSession,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    invitation_id: uuid.UUID,
    accept: bool,
) -> InvitationOut:
    """Join (accept) or later (decline). The same answer again returns it."""
    invitation = await _theirs(db, viewer, duo_id, invitation_id)
    now = datetime.now(UTC)
    answer = InvitationStatus.ACCEPTED if accept else InvitationStatus.DECLINED
    if invitation.status is InvitationStatus.PENDING and invitation.expires_at <= now:
        invitation.status = InvitationStatus.EXPIRED
        _changed(db, invitation, "updated")
        await db.commit()
        raise gone("invitation_expired", "That invitation has expired.")
    if invitation.status is InvitationStatus.EXPIRED:
        raise gone("invitation_expired", "That invitation has expired.")
    if invitation.status is InvitationStatus.PENDING:
        invitation.status = answer
        invitation.responded_at = now
        invitation.seen_at = invitation.seen_at or now
        _changed(db, invitation, "updated")
        await db.commit()
    elif invitation.status is not answer:
        raise conflict("invitation_answered", "You've already answered that invitation.")
    return view(invitation, viewer, now)


async def mark_seen(
    db: AsyncSession, viewer: uuid.UUID, duo_id: uuid.UUID, invitation_id: uuid.UUID
) -> InvitationOut:
    """The invited member has seen it: the sender's "sent" becomes "pending"."""
    invitation = await _theirs(db, viewer, duo_id, invitation_id)
    if invitation.seen_at is None:
        invitation.seen_at = datetime.now(UTC)
        _changed(db, invitation, "updated")
        await db.commit()
    return view(invitation, viewer)


async def expire_job(db: AsyncSession) -> int:
    """The housekeeping job: every invitation past its time, for every Duo."""
    expired = await expire_due(db)
    await db.commit()
    return expired
