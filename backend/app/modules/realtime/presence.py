"""Presence in Valkey, shared by every API instance.

Each open connection keeps one key, ``rt:presence:<user>:<connection>``, holding
whether the app is visible and which Duo room it's in. The key lives 60 s and
the connection refreshes it every 20 s, so a crashed instance's connections
disappear on their own. A set per student (``rt:presence:<user>``) lists the
connections to read.

A student's presence *in one Duo*, as the other member sees it:

- ``in_activity`` (with the room) if any of their connections is in a room of
  that Duo with the app on screen (an app sent to the background from inside
  a room is away, not still in the Games Room);
- ``online`` if any connection is visible;
- ``away`` if they're connected but every connection is in the background;
- ``offline`` otherwise.

Presence is best effort: if Valkey can't be reached, the student simply
appears offline and the app keeps working.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.logging import get_logger
from app.db.enums import ActivityKind
from app.modules.realtime.protocol import PresenceState

log = get_logger(__name__)

TTL_SECONDS = 60
REFRESH_SECONDS = 20.0


@dataclass(frozen=True)
class ConnectionPresence:
    visible: bool
    duo_id: uuid.UUID | None = None
    room: str | None = None
    activity: ActivityKind | None = None


@dataclass(frozen=True)
class Presence:
    state: PresenceState
    room: str | None = None
    activity: str | None = None


OFFLINE = Presence(state="offline")


def _set_key(user_id: uuid.UUID) -> str:
    return f"rt:presence:{user_id}"


def _key(user_id: uuid.UUID, connection_id: str) -> str:
    return f"rt:presence:{user_id}:{connection_id}"


class PresenceStore:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    async def put(self, user_id: uuid.UUID, connection_id: str, state: ConnectionPresence) -> None:
        value = json.dumps(
            {
                "visible": state.visible,
                "duo": str(state.duo_id) if state.duo_id else None,
                "room": state.room,
                "activity": state.activity.value if state.activity else None,
            }
        )
        try:
            async with self.redis.pipeline(transaction=True) as pipe:
                pipe.set(_key(user_id, connection_id), value, ex=TTL_SECONDS)
                pipe.sadd(_set_key(user_id), connection_id)
                pipe.expire(_set_key(user_id), TTL_SECONDS * 2)
                await pipe.execute()
        except RedisError:
            log.warning("presence_unavailable")

    async def remove(self, user_id: uuid.UUID, connection_id: str) -> None:
        try:
            async with self.redis.pipeline(transaction=True) as pipe:
                pipe.delete(_key(user_id, connection_id))
                pipe.srem(_set_key(user_id), connection_id)
                await pipe.execute()
        except RedisError:
            log.warning("presence_unavailable")

    async def of(self, user_id: uuid.UUID, duo_id: uuid.UUID) -> Presence:
        """``user_id``'s presence in ``duo_id``, across all their connections."""
        try:
            members = [
                m.decode() if isinstance(m, bytes) else str(m)
                for m in await self.redis.smembers(_set_key(user_id))
            ]
            if not members:
                return OFFLINE
            values = await self.redis.mget([_key(user_id, m) for m in members])
            stale = [m for m, value in zip(members, values, strict=True) if value is None]
            if stale:
                await self.redis.srem(_set_key(user_id), *stale)
        except RedisError:
            log.warning("presence_unavailable")
            return OFFLINE
        states = [json.loads(value) for value in values if value is not None]
        if not states:
            return OFFLINE
        for state in states:
            if state.get("duo") == str(duo_id) and state.get("room") and state.get("visible"):
                return Presence(
                    state="in_activity",
                    room=str(state["room"]),
                    activity=state.get("activity"),
                )
        if any(state.get("visible") for state in states):
            return Presence(state="online")
        return Presence(state="away")

    async def online_states(self, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
        """Online/away/offline status for each user in ``user_ids`` (best effort)."""
        result: dict[uuid.UUID, str] = dict.fromkeys(user_ids, "offline")
        if not user_ids:
            return result
        try:
            for uid in user_ids:
                members = [
                    m.decode() if isinstance(m, bytes) else str(m)
                    for m in await self.redis.smembers(_set_key(uid))
                ]
                if not members:
                    continue
                values = await self.redis.mget([_key(uid, m) for m in members])
                states = [json.loads(v) for v in values if v is not None]
                if not states:
                    continue
                result[uid] = "online" if any(s.get("visible") for s in states) else "away"
        except RedisError:
            log.warning("presence_unavailable")
        return result
