"""Outbox events that students hear about live.

Registered on every outbox dispatcher (the API's and the worker's), these turn
committed changes into realtime envelopes (see ``hub.py``):

- ``match.created`` → ``match:new`` to both members (the app re-reads its matches);
- ``duo.ended`` → both members' connections leave the Duo's room, then
  ``duo:ended`` to both (no reason);
- ``account.restricted`` → the student's connections get ``session:revoked``
  and close;
- ``session.revoked`` (a logout) → that session's connections close.

Delivery is at least once (the outbox), so a student may hear an event twice;
the app treats each as "re-read", which is harmless to repeat. A failure to
publish raises, and the outbox retries.
"""

from __future__ import annotations

import uuid

from redis.asyncio import Redis

from app.infra.outbox import OutboxDispatcher, OutboxMessage
from app.modules.auth.sessions import SESSION_REVOKED
from app.modules.duos.lifecycle import DUO_ENDED, MATCH_CREATED
from app.modules.moderation.actions import ACCOUNT_RESTRICTED
from app.modules.realtime.hub import publish, to_users
from app.modules.realtime.protocol import event


def _members(message: OutboxMessage) -> list[uuid.UUID]:
    return [uuid.UUID(str(member)) for member in message.payload.get("members", [])]


def register(dispatcher: OutboxDispatcher, redis: Redis) -> None:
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

    dispatcher.register(MATCH_CREATED, match_created)
    dispatcher.register(DUO_ENDED, duo_ended)
    dispatcher.register(ACCOUNT_RESTRICTED, account_restricted)
    dispatcher.register(SESSION_REVOKED, session_revoked)
