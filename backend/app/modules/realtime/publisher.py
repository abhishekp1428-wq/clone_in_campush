"""Outbox events that students hear about live.

Registered on every outbox dispatcher (the API's and the worker's), these turn
committed changes into realtime envelopes (see ``hub.py``):

- ``match.created`` → ``match:new`` to both members (the app re-reads its matches);
- ``duo.ended`` → both members' connections leave the Duo's room, then
  ``duo:ended`` to both (no reason);
- ``duo.after_dark`` (a member's After dark switch changed) → ``duo:after-dark``
- ``duo.named`` (the Duo's name, a proposal or a board switch changed) → ``duo:named``
  to both, who re-read the Duo and its runs;
- ``account.restricted`` → the student's connections get ``session:revoked``
  and close;
- ``session.revoked`` (a logout) → that session's connections close;
- ``message.sent`` → ``message:new`` to both members, each as they see it (from
  "me" or "them"; the sender's copy carries their client id). The text is read
  and decrypted here, never kept in the outbox;
- ``message.reaction`` → ``message:reaction`` to both, each as they see it;
- ``message.read`` (only emitted with reciprocal receipts) → ``message:read`` to
  the other member;
- ``message.changed`` (the sender edited it or took it back) → ``message:changed``
  to both, who then re-read it; the words never travel in the outbox;
- ``message.delivered`` → ``message:delivered`` to the sender: the second tick;
- ``message.removed`` (a moderator) → ``message:removed`` to both.
- ``activity.changed`` → to both members: ``activity:answered`` (who answered
  which round, never what), ``activity:ready`` (both are in), or the run as each
  member sees it (``activity:started``, ``activity:revealed``,
  ``activity:completed``, ``activity:updated``). The view is built here from the
  sealed answers, so nothing unrevealed can reach the other member. A Swim Team
  run's completion also clears its live start (``realtime.swim``).

Delivery is at least once (the outbox), so a student may hear an event twice;
the app treats each as "re-read", which is harmless to repeat. A failure to
publish raises, and the outbox retries.
"""

from __future__ import annotations

import uuid

from redis.asyncio import Redis

from app.core.crypto import FieldCipher
from app.db.database import Database
from app.db.enums import ActivityKind, MatchStatus, MessageReactionKind
from app.db.models import ActivityRun, DuoMessage, Match
from app.infra.outbox import OutboxDispatcher, OutboxMessage
from app.modules.activities.service import ACTIVITY_CHANGED, view_for
from app.modules.auth.sessions import SESSION_REVOKED
from app.modules.chat.schemas import EMOJI
from app.modules.chat.service import (
    MESSAGE_CHANGED,
    MESSAGE_DELIVERED,
    MESSAGE_REACTION,
    MESSAGE_READ,
    MESSAGE_SENT,
    message_out,
)
from app.modules.duos.after_dark import DUO_AFTER_DARK, hidden_kinds
from app.modules.duos.lifecycle import DUO_ENDED, DUO_NAMED, MATCH_CREATED
from app.modules.moderation.actions import ACCOUNT_RESTRICTED, MESSAGE_REMOVED
from app.modules.realtime import rooms_events
from app.modules.realtime import swim as swim_state
from app.modules.realtime.hub import publish, to_users
from app.modules.realtime.protocol import event


def _open(match: Match | None) -> bool:
    """Chat events of a Duo that has ended since are dropped (both members were told)."""
    return match is not None and match.status is MatchStatus.ACTIVE


def _members(message: OutboxMessage) -> list[uuid.UUID]:
    return [uuid.UUID(str(member)) for member in message.payload.get("members", [])]


def register(
    dispatcher: OutboxDispatcher, redis: Redis, database: Database, cipher: FieldCipher
) -> None:
    async def match_created(message: OutboxMessage) -> None:
        duo_id = str(message.payload["duoId"])
        await to_users(
            redis, _members(message), event("match:new", at=message.created_at, duoId=duo_id)
        )

    async def duo_ended(message: OutboxMessage) -> None:
        duo_id = str(message.payload["duoId"])
        await publish(redis, {"kind": "leave_duo", "duo": duo_id})
        await to_users(
            redis, _members(message), event("duo:ended", at=message.created_at, duoId=duo_id)
        )

    async def duo_after_dark(message: OutboxMessage) -> None:
        """A member's After dark switch changed: both phones re-read the Duo and its
        runs (the shelf may have appeared or gone). Only the id travels."""
        duo_id = uuid.UUID(str(message.payload["duoId"]))
        async with database.session() as db:
            match = await db.get(Match, duo_id)
        if match is None or not _open(match):
            return
        await to_users(
            redis,
            [match.user_low_id, match.user_high_id],
            event("duo:after-dark", at=message.created_at, duoId=str(duo_id)),
        )

    async def duo_named(message: OutboxMessage) -> None:
        """The Duo's name, a proposal or a member's board switch changed: both phones
        re-read the Duo. Only the id travels."""
        duo_id = uuid.UUID(str(message.payload["duoId"]))
        async with database.session() as db:
            match = await db.get(Match, duo_id)
        if match is None or not _open(match):
            return
        await to_users(
            redis,
            [match.user_low_id, match.user_high_id],
            event("duo:named", at=message.created_at, duoId=str(duo_id)),
        )

    async def account_restricted(message: OutboxMessage) -> None:
        await publish(redis, {"kind": "evict", "users": [str(message.payload["userId"])]})

    async def session_revoked(message: OutboxMessage) -> None:
        await publish(redis, {"kind": "evict", "session": str(message.payload["sessionId"])})

    async def message_sent(message: OutboxMessage) -> None:
        async with database.session() as db:
            stored = await db.get(DuoMessage, uuid.UUID(str(message.payload["messageId"])))
            match = await db.get(Match, stored.match_id) if stored else None
            if stored is None or not _open(match) or stored.removed_at is not None:
                return  # gone since (the Duo ended, a moderator removed it)
            assert match is not None
            for member in (match.user_low_id, match.user_high_id):
                dto = message_out(cipher, member, stored).model_dump(mode="json", by_alias=True)
                await to_users(
                    redis,
                    [member],
                    event("message:new", at=stored.created_at, duoId=str(match.id), message=dto),
                )

    async def message_reaction(message: OutboxMessage) -> None:
        payload = message.payload
        reactor = uuid.UUID(str(payload["userId"]))
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(payload["duoId"])))
        if match is None or not _open(match):
            return
        kind = payload.get("reaction")
        emoji = EMOJI[MessageReactionKind(kind)] if kind else None
        for member in (match.user_low_id, match.user_high_id):
            await to_users(
                redis,
                [member],
                event(
                    "message:reaction",
                    at=message.created_at,
                    duoId=str(match.id),
                    messageId=str(payload["messageId"]),
                    emoji=emoji,
                    **{"from": "me" if member == reactor else "them"},
                ),
            )

    async def message_read(message: OutboxMessage) -> None:
        payload = message.payload
        reader = uuid.UUID(str(payload["readerId"]))
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(payload["duoId"])))
        if match is None or not _open(match):
            return
        other = match.user_high_id if match.user_low_id == reader else match.user_low_id
        await to_users(
            redis,
            [other],
            event(
                "message:read",
                at=message.created_at,
                duoId=str(match.id),
                upToSeq=int(payload["upToSeq"]),
            ),
        )

    async def message_changed(message: OutboxMessage) -> None:
        """The sender edited a message or took it back: both re-read it, each as
        they see it. The words never travel in the outbox."""
        payload = message.payload
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(payload["duoId"])))
        if match is None or not _open(match):
            return
        await to_users(
            redis,
            [match.user_low_id, match.user_high_id],
            event(
                "message:changed",
                at=message.created_at,
                duoId=str(match.id),
                messageId=str(payload["messageId"]),
            ),
        )

    async def message_delivered(message: OutboxMessage) -> None:
        """The other device has the conversation up to here: the second tick."""
        payload = message.payload
        to_user = uuid.UUID(str(payload["toUserId"]))
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(payload["duoId"])))
        if match is None or not _open(match):
            return
        sender = match.user_high_id if match.user_low_id == to_user else match.user_low_id
        await to_users(
            redis,
            [sender],
            event(
                "message:delivered",
                at=message.created_at,
                duoId=str(match.id),
                upToSeq=int(payload["upToSeq"]),
            ),
        )

    async def message_removed(message: OutboxMessage) -> None:
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(message.payload["duoId"])))
        if match is None or not _open(match):
            return
        await to_users(
            redis,
            [match.user_low_id, match.user_high_id],
            event(
                "message:removed",
                at=message.created_at,
                duoId=str(match.id),
                messageId=str(message.payload["messageId"]),
            ),
        )

    async def activity_changed(message: OutboxMessage) -> None:
        payload = message.payload
        change = str(payload["change"])
        # Nobody, for a game the housekeeping job ended after two weeks quiet.
        actor = None if payload.get("by") is None else uuid.UUID(str(payload["by"]))
        async with database.session() as db:
            run = await db.get(ActivityRun, uuid.UUID(str(payload["runId"])))
            if run is not None and change == "completed" and run.kind is ActivityKind.SWIM_TEAM:
                # A swim over (both results, a drop, End game, the idle sweep): its live
                # start goes, so steering stops being relayed and no phone is handed it
                # again. Whatever else becomes of this event.
                await swim_state.clear(redis, run.id, ())
            match = await db.get(Match, run.match_id) if run else None
            if run is None or not _open(match):
                return  # gone since (the Duo ended)
            assert match is not None
            if run.kind in await hidden_kinds(db, match.id):
                return  # an After dark game, while either member has it off
            duo_id = str(match.id)
            for member in (match.user_low_id, match.user_high_id):
                if change == "answered":
                    envelope = event(
                        "activity:answered",
                        at=message.created_at,
                        duoId=duo_id,
                        runId=str(run.id),
                        kind=run.kind.value,
                        roundKey=payload.get("roundKey"),
                        by="me" if member == actor else "them",
                    )
                elif change == "ready":
                    envelope = event(
                        "activity:ready",
                        at=message.created_at,
                        duoId=duo_id,
                        runId=str(run.id),
                        kind=run.kind.value,
                    )
                else:
                    shown = await view_for(db, cipher, run, member, listed=True)
                    if shown is None:
                        continue
                    envelope = event(
                        f"activity:{change}",
                        at=message.created_at,
                        duoId=duo_id,
                        run=shown.model_dump(mode="json", by_alias=True),
                    )
                await to_users(redis, [member], envelope)

    dispatcher.register(MATCH_CREATED, match_created)
    dispatcher.register(DUO_ENDED, duo_ended)
    dispatcher.register(DUO_AFTER_DARK, duo_after_dark)
    dispatcher.register(DUO_NAMED, duo_named)
    dispatcher.register(ACCOUNT_RESTRICTED, account_restricted)
    dispatcher.register(SESSION_REVOKED, session_revoked)
    dispatcher.register(MESSAGE_SENT, message_sent)
    dispatcher.register(MESSAGE_REACTION, message_reaction)
    dispatcher.register(MESSAGE_READ, message_read)
    dispatcher.register(MESSAGE_CHANGED, message_changed)
    dispatcher.register(MESSAGE_DELIVERED, message_delivered)
    dispatcher.register(MESSAGE_REMOVED, message_removed)
    dispatcher.register(ACTIVITY_CHANGED, activity_changed)
    # Invitations, the queue, reactions and shared playback (Phase 15).
    rooms_events.register(dispatcher, redis, database)
