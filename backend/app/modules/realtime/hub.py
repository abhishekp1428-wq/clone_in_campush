"""The realtime hub: this instance's connections, and fan-out between instances.

Every API instance subscribes to one Valkey pub/sub channel. Anything that must
reach students (an outbox event, a presence change) is **published** to it as an
envelope naming its audience, and every instance delivers it to its own
matching connections:

- ``{"kind": "event", "users": [...], "event": {...}}``: every connection of
  those students;
- ``{"kind": "event", "duo": id, "except": user, "event": {...}}``: every
  connection that joined that Duo, except the student it's about;
- ``{"kind": "leave_duo", "duo": id}``: connections leave that Duo's room (it ended);
- ``{"kind": "evict", "users": [...]}`` / ``{"kind": "evict", "session": id}``:
  those connections get ``session:revoked`` and close with 4401.

Pub/sub doesn't keep messages: a connection that misses one (it was
reconnecting) catches up from REST after it reconnects. Nothing depends on the
socket for correctness. One channel for everything is enough at campus scale;
per-room channels are the next step if it isn't.

Each connection has a bounded outbound queue; one that falls too far behind is
closed (1013) rather than buffered without limit.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections import defaultdict, deque
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings
from app.core.logging import get_logger
from app.db.enums import ActivityKind
from app.modules.realtime.protocol import (
    CLOSE_GOING_AWAY,
    CLOSE_TRY_LATER,
    CLOSE_UNAUTHORIZED,
    OUTBOUND_QUEUE,
    event,
)

log = get_logger(__name__)

CHANNEL = "campus-crush:realtime"
RESUBSCRIBE_SECONDS = 2.0
# How long to wait for Valkey to confirm SUBSCRIBE before treating the
# connection as lost. The confirmation is a round trip on a live socket.
SUBSCRIBE_TIMEOUT_SECONDS = 5.0


# --- publishing (any process: the API, the worker) ----------------------------------------------


async def publish(redis: Redis, envelope: dict[str, Any]) -> None:
    """Sends an envelope to every instance. Raises if Valkey can't be reached, so an
    outbox handler is retried."""
    await redis.publish(CHANNEL, json.dumps(envelope, separators=(",", ":")))


async def to_users(redis: Redis, users: list[uuid.UUID], message: dict[str, Any]) -> None:
    await publish(redis, {"kind": "event", "users": [str(u) for u in users], "event": message})


async def to_duo(
    redis: Redis, duo_id: uuid.UUID, message: dict[str, Any], *, except_user: uuid.UUID | None
) -> None:
    await publish(
        redis,
        {
            "kind": "event",
            "duo": str(duo_id),
            "except": str(except_user) if except_user else None,
            "event": message,
        },
    )


# --- connections on this instance ---------------------------------------------------------------


@dataclass(eq=False)
class Connection:
    """One open socket. Its own tasks write to the socket; anything else enqueues."""

    user_id: uuid.UUID
    session_id: uuid.UUID
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    outbound: asyncio.Queue[dict[str, Any]] = field(
        default_factory=lambda: asyncio.Queue(maxsize=OUTBOUND_QUEUE)
    )
    duos: set[uuid.UUID] = field(default_factory=set)
    room: tuple[uuid.UUID, str] | None = None
    listen_room_id: uuid.UUID | None = None
    # The game it's in, in that room (always one of that room's).
    activity: ActivityKind | None = None
    visible: bool = True
    close_code: int | None = None
    closing: asyncio.Event = field(default_factory=asyncio.Event)

    def send(self, message: dict[str, Any]) -> None:
        if self.closing.is_set():
            return
        try:
            self.outbound.put_nowait(message)
        except asyncio.QueueFull:
            # Too far behind: what's queued is dropped and it reconnects and resyncs.
            log.warning("realtime_slow_consumer", connection=self.id)
            while not self.outbound.empty():
                self.outbound.get_nowait()
            self.close(CLOSE_TRY_LATER)

    def close(self, code: int) -> None:
        """Asks the connection to close once what's queued is sent."""
        if not self.closing.is_set():
            self.close_code = code
            self.closing.set()

    def leave_duo(self, duo_id: uuid.UUID) -> bool:
        """Leaves a Duo's room; True if it was in it."""
        if duo_id not in self.duos:
            return False
        self.duos.discard(duo_id)
        if self.room and self.room[0] == duo_id:
            self.room = None
            self.activity = None
        return True


class RealtimeHub:
    def __init__(self, settings: Settings) -> None:
        # Pub/sub blocks on reads, so it gets its own connection without a read timeout.
        self._client = Redis.from_url(
            settings.redis_url.get_secret_value(),
            socket_connect_timeout=settings.redis_timeout_seconds,
            socket_timeout=None,
            health_check_interval=30,
        )
        self._by_user: dict[uuid.UUID, set[Connection]] = defaultdict(set)
        # Frames received per student, across all their sockets here: a rate
        # per socket let one account open ten and send ten times as much.
        self._frames: dict[uuid.UUID, deque[float]] = {}
        # Swim Team's steering has its own budget, per student (GAME_INPUT_PER_SECOND).
        self._game_inputs: dict[uuid.UUID, deque[float]] = {}
        self._listener: asyncio.Task[None] | None = None
        self._subscribed = asyncio.Event()

    def add(self, connection: Connection) -> None:
        self._by_user[connection.user_id].add(connection)

    def remove(self, connection: Connection) -> None:
        connections = self._by_user.get(connection.user_id)
        if connections is not None:
            connections.discard(connection)
            if not connections:
                del self._by_user[connection.user_id]
                self._frames.pop(connection.user_id, None)
                self._game_inputs.pop(connection.user_id, None)

    def frames_of(self, user_id: uuid.UUID) -> deque[float]:
        """When this student's recent frames arrived, shared by their sockets here."""
        return self._frames.setdefault(user_id, deque())

    def game_inputs_of(self, user_id: uuid.UUID) -> deque[float]:
        """When this student's recent steering arrived, shared by their sockets here."""
        return self._game_inputs.setdefault(user_id, deque())

    def count(self, user_id: uuid.UUID) -> int:
        return len(self._by_user.get(user_id, ()))

    def try_add(self, connection: Connection, limit: int) -> bool:
        """Adds ``connection`` unless its student already has ``limit`` here.
        Checking and adding in one step keeps the limit a limit."""
        if self.count(connection.user_id) >= limit:
            return False
        self.add(connection)
        return True

    @property
    def listening(self) -> bool:
        """Whether this instance is still receiving what's published."""
        return self._listener is not None and not self._listener.done()

    def connections(self) -> list[Connection]:
        return [c for connections in self._by_user.values() for c in connections]

    def deliver(self, envelope: dict[str, Any]) -> None:
        """Delivers one envelope to this instance's matching connections."""
        kind = envelope.get("kind")
        if kind == "event":
            message = envelope.get("event")
            if not isinstance(message, dict):
                return
            if "users" in envelope:
                for user in _ids(envelope["users"]):
                    for connection in list(self._by_user.get(user, ())):
                        connection.send(message)
            elif "duo" in envelope:
                duo = _id(envelope["duo"])
                skip = _id(envelope.get("except"))
                for connection in self.connections():
                    if duo in connection.duos and connection.user_id != skip:
                        connection.send(message)
        elif kind == "leave_duo":
            duo = _id(envelope.get("duo"))
            if duo is not None:
                for connection in self.connections():
                    connection.leave_duo(duo)
        elif kind == "evict":
            session = _id(envelope.get("session"))
            users = set(_ids(envelope.get("users", [])))
            for connection in self.connections():
                if connection.user_id in users or connection.session_id == session:
                    connection.send(event("session:revoked"))
                    connection.close(CLOSE_UNAUTHORIZED)

    # --- the subscription ------------------------------------------------------------------------

    async def start(self) -> None:
        self._listener = asyncio.create_task(self._listen())

    def _resync(self) -> None:
        """Tells every connection here to read everything again.

        ``ready`` is what the app already acts on after a reconnect, so this
        reuses that path rather than inventing an event the client would have
        to learn.
        """
        connections = self.connections()
        if not connections:
            return
        log.info("realtime_resync_after_subscription_lost", connections=len(connections))
        message = event("ready")
        for connection in connections:
            connection.send(message)

    async def wait_subscribed(self) -> None:
        """Returns once this instance receives what's published (startup, tests)."""
        await self._subscribed.wait()

    async def stop(self) -> None:
        for connection in self.connections():
            connection.close(CLOSE_GOING_AWAY)
        if self._listener is not None:
            self._listener.cancel()
            with suppress(asyncio.CancelledError):
                await self._listener
        await self._client.aclose()

    async def _listen(self) -> None:
        # Valkey pub/sub keeps nothing: anything published while this instance
        # is not subscribed is gone, and the outbox has already marked it
        # dispatched. The connections themselves stay open throughout, so
        # without this the app would sit there looking fine and quietly miss
        # whatever happened during the gap.
        lost = False
        while True:
            # Not ignoring the subscribe reply: `subscribe()` returns once the
            # command has been *sent*, and Valkey drops anything published
            # before it has actually registered this subscriber. Waiting for
            # the confirmation closes a window where events vanish with nothing
            # to show for it.
            pubsub = self._client.pubsub(ignore_subscribe_messages=False)
            try:
                await pubsub.subscribe(CHANNEL)
                while True:
                    reply = await pubsub.get_message(timeout=SUBSCRIBE_TIMEOUT_SECONDS)
                    if reply is None:
                        raise ConnectionError("no answer to SUBSCRIBE")
                    if reply.get("type") == "subscribe":
                        break
                self._subscribed.set()
                if lost:
                    lost = False
                    self._resync()
                while True:
                    message = await pubsub.get_message(timeout=1.0)
                    if message is None or message.get("type") != "message":
                        continue
                    try:
                        envelope = json.loads(message["data"])
                    except (TypeError, ValueError):
                        continue
                    if isinstance(envelope, dict):
                        try:
                            self.deliver(envelope)
                        except Exception:
                            # One envelope that breaks delivery costs that
                            # envelope, not realtime for every student here.
                            log.exception("realtime_delivery_failed")
            except (RedisError, OSError):
                self._subscribed.clear()
                lost = True
                log.warning("realtime_subscription_lost")
                await asyncio.sleep(RESUBSCRIBE_SECONDS)
            except Exception:
                # Anything else used to end this task for good: realtime
                # stopped silently until a restart. Start over instead.
                self._subscribed.clear()
                lost = True
                log.exception("realtime_listener_failed")
                await asyncio.sleep(RESUBSCRIBE_SECONDS)
            finally:
                with suppress(RedisError, OSError, RuntimeError):
                    # redis 8.1 leaves aclose() untyped and 8.2 types it: right for both.
                    await pubsub.aclose()  # type: ignore[no-untyped-call,unused-ignore]


def _id(value: object) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value)) if value else None
    except ValueError:
        return None


def _ids(values: object) -> list[uuid.UUID]:
    if not isinstance(values, list):
        return []
    return [uid for uid in (_id(v) for v in values) if uid is not None]
