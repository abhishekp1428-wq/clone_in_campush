"""Outbox events that students hear about live.

Registered on every outbox dispatcher (the API's and the worker's), these turn
committed changes into realtime envelopes (see ``hub.py``):

- ``match.created`` → ``match:new`` to both members (the app re-reads its matches);
- ``duo.ended`` → both members' connections leave the Duo's room, then
  ``duo:ended`` to both (no reason);
- ``account.restricted`` → the student's connections get ``session:revoked``
  and close;
- ``session.revoked`` (a logout) → that session's connections close;
- ``message.sent`` → ``message:new`` to both members, each as they see it (from
  "me" or "them"; the sender's copy carries their client id). The text is read
  and decrypted here, never kept in the outbox;
- ``message.reaction`` → ``message:reaction`` to both, each as they see it;
- ``message.read`` (only emitted with reciprocal receipts) → ``message:read`` to
  the other member;
- ``message.removed`` (a moderator) → ``message:removed`` to both.

Delivery is at least once (the outbox), so a student may hear an event twice;
the app treats each as "re-read", which is harmless to repeat. A failure to
publish raises, and the outbox retries.
"""

from __future__ import annotations

import uuid

from redis.asyncio import Redis

from app.core.crypto import FieldCipher
from app.db.database import Database
from app.db.enums import MatchStatus, MessageReactionKind
from app.db.models import DuoMessage, Match
from app.infra.outbox import OutboxDispatcher, OutboxMessage
from app.modules.auth.sessions import SESSION_REVOKED
from app.modules.chat.schemas import EMOJI
from app.modules.chat.service import MESSAGE_REACTION, MESSAGE_READ, MESSAGE_SENT, message_out
from app.modules.duos.lifecycle import DUO_ENDED, MATCH_CREATED
from app.modules.moderation.actions import ACCOUNT_RESTRICTED, MESSAGE_REMOVED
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

    dispatcher.register(MATCH_CREATED, match_created)
    dispatcher.register(DUO_ENDED, duo_ended)
    dispatcher.register(ACCOUNT_RESTRICTED, account_restricted)
    dispatcher.register(SESSION_REVOKED, session_revoked)
    dispatcher.register(MESSAGE_SENT, message_sent)
    dispatcher.register(MESSAGE_REACTION, message_reaction)
    dispatcher.register(MESSAGE_READ, message_read)
    dispatcher.register(MESSAGE_REMOVED, message_removed)
