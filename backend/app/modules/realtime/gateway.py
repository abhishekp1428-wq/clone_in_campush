"""The realtime gateway: ``GET /v1/realtime``, a WebSocket per open app.

The handshake:

1. The ``Origin`` must be one of the app's origins (``CORS_ALLOWED_ORIGINS``);
   otherwise the upgrade is refused before it's accepted, so another site can't
   open a socket with the student's cookie (cross-site WebSocket hijacking).
2. The session cookie must name a live session of a verified student (a
   college and a passed live check, as ``CurrentStudentDep``). No token is ever
   put in the URL. Otherwise the socket is accepted and closed at once with 4401
   (sign in) or 4403 (not allowed), so the app knows not to keep reconnecting.

After that, three tasks run per connection until any of them ends:

- **receive**: frames from the app, with the limits in ``protocol.py`` (size,
  rate, JSON commands only, and a ping at least every 75 s);
- **send**: the connection's outbound queue, in order; then the close frame;
- **keepalive**: refreshes presence every 20 s and, every 60 s, re-checks the
  session and every joined Duo (the outbox evicts at once; this is the backstop).

Every command naming a Duo is authorised again when it arrives: the student must
be a member, the Duo open, and the two able to interact (``duos.service``).
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections import deque
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, FastAPI, WebSocket
from pydantic import ValidationError
from sqlalchemy import or_, select

from app.core.errors import AppError
from app.core.logging import get_logger
from app.db.enums import ActivityKind, ActivityRunStatus, MatchStatus, MediaKind
from app.db.models import ActivityAnswer, ActivityRun, Match
from app.modules.activities.rules import swim as swim_rules
from app.modules.auth.sessions import refresh_session, resolve_session, session_is_live
from app.modules.campus_games import service as campus_games_service
from app.modules.colleges.service import membership_of
from app.modules.duos import after_dark
from app.modules.duos.service import member_duo
from app.modules.listen import service as listen_service
from app.modules.realtime import swim as swim_state
from app.modules.realtime.hub import Connection, RealtimeHub, to_duo, to_users
from app.modules.realtime.presence import (
    REFRESH_SECONDS,
    ConnectionPresence,
    PresenceStore,
)
from app.modules.realtime.protocol import (
    CLOSE_FORBIDDEN,
    CLOSE_IDLE,
    CLOSE_POLICY,
    CLOSE_RATE_LIMITED,
    CLOSE_TOO_BIG,
    CLOSE_TOO_MANY_CONNECTIONS,
    CLOSE_UNAUTHORIZED,
    CLOSE_UNSUPPORTED,
    COMMAND,
    GAME_INPUT_PER_SECOND,
    IDLE_TIMEOUT_SECONDS,
    MAX_CONNECTIONS_PER_USER,
    MAX_FRAME_BYTES,
    RATE_MAX_MESSAGES,
    RATE_WINDOW_SECONDS,
    REVALIDATE_SECONDS,
    TYPING_EVERY_SECONDS,
    CampusGameAction,
    CampusGameSync,
    DuoJoin,
    DuoLeave,
    GameInput,
    GameLeave,
    GameReady,
    ListenEnter,
    ListenLeave,
    MediaCommandMessage,
    MovieReaction,
    Ping,
    RoomEnter,
    RoomLeave,
    Typing,
    TypingStopped,
    Visibility,
    event,
)
from app.modules.rooms import service as rooms_service
from app.modules.rooms.invitations import ACTIVITY_ROOM
from app.modules.rooms.schemas import MediaCommand

log = get_logger(__name__)

AFTER_DARK_VALUES = frozenset(kind.value for kind in after_dark.AFTER_DARK_KINDS)
# How long a live game trusts its last After dark check before asking the database again.
AFTER_DARK_RECHECK_SECONDS = 5.0


@dataclass
class _Seat:
    """A Swim Team run this connection said it's ready for: who's in it, and when
    After dark was last confirmed on for it."""

    duo_id: uuid.UUID
    members: tuple[uuid.UUID, uuid.UUID]
    partner: uuid.UUID
    checked: float


router = APIRouter(tags=["realtime"])

# How long a closing connection may take to send what's still queued.
FLUSH_SECONDS = 2.0


@dataclass(frozen=True)
class _Student:
    user_id: uuid.UUID
    session_id: uuid.UUID


async def _authenticate(app: FastAPI, websocket: WebSocket) -> _Student | int:
    """The signed-in, verified student, or the close code that says why not."""
    settings = app.state.settings
    token = websocket.cookies.get(settings.session_cookie_name)
    if not token:
        return CLOSE_UNAUTHORIZED
    # A socket carries a student's whole Duo: who they are must come from a
    # session the server resolved, never from the shape of the cookie, and a
    # failed lookup must close the socket rather than adopt a demo identity.
    async with app.state.db.session() as db:
        resolved = await resolve_session(db, token, settings)
        if resolved is None:
            return CLOSE_UNAUTHORIZED
        if resolved.due_refresh:
            await refresh_session(app.state.db, resolved, settings)
        found = await membership_of(db, resolved.user.id)
        if (
            found is None
            or not found[1].is_active
            or resolved.user.human_verified_at is None
            or resolved.user.id_verified_at is None
        ):
            return CLOSE_FORBIDDEN
        return _Student(user_id=resolved.user.id, session_id=resolved.session_id)


@router.websocket("/realtime")
async def realtime(websocket: WebSocket) -> None:
    app: FastAPI = websocket.app
    origin = websocket.headers.get("origin")
    trusted = app.state.settings.cors_allowed_origins
    is_local = (
        app.state.settings.app_env.value == "local"
        and origin is not None
        and (origin.startswith("http://localhost:") or origin.startswith("http://127.0.0.1:"))
    )
    if origin not in trusted and not is_local:
        log.warning("realtime_origin_refused")
        await websocket.close(code=CLOSE_FORBIDDEN)  # before accepting: an HTTP 403
        return
    await websocket.accept()
    student = await _authenticate(app, websocket)
    if isinstance(student, int):
        await websocket.close(code=student)
        return
    hub: RealtimeHub = app.state.realtime
    connection = Connection(user_id=student.user_id, session_id=student.session_id)
    # ``ready`` is queued before the connection can receive anything, so it is
    # always the first frame: an event published in the gap used to arrive
    # ahead of it (RT-004).
    connection.send(event("ready"))
    if not hub.try_add(connection, MAX_CONNECTIONS_PER_USER):
        await websocket.close(code=CLOSE_TOO_MANY_CONNECTIONS)
        return
    await _Session(app, websocket, connection).run()


class _Session:
    def __init__(self, app: FastAPI, websocket: WebSocket, connection: Connection) -> None:
        self.app = app
        self.websocket = websocket
        self.connection = connection
        self.hub: RealtimeHub = app.state.realtime
        self.redis = app.state.redis.client
        self.presence = PresenceStore(self.redis)
        # Shared with the student's other sockets on this instance.
        self._recent: deque[float] = self.hub.frames_of(connection.user_id)
        self._steering: deque[float] = self.hub.game_inputs_of(connection.user_id)
        self._seats: dict[uuid.UUID, _Seat] = {}
        self._typed: dict[uuid.UUID, float] = {}

    # --- the connection's life -------------------------------------------------------------------

    async def run(self) -> None:
        """Serves a connection already in the hub, with ``ready`` queued."""
        conn = self.connection
        tasks: list[asyncio.Task[None]] = []
        try:
            with suppress(Exception):
                await self._store_presence()
            with suppress(Exception):
                await self._announce()
            sender = asyncio.create_task(self._send())
            tasks = [
                asyncio.create_task(self._receive()),
                asyncio.create_task(self._keepalive()),
                sender,
            ]
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            # Whatever ended it, what's queued (e.g. session:revoked) goes out before the close.
            conn.close(conn.close_code or 1000)
            with suppress(TimeoutError, Exception):
                await asyncio.wait_for(asyncio.shield(sender), FLUSH_SECONDS)
        finally:
            for task in tasks:
                task.cancel()
            for task in tasks:
                with suppress(asyncio.CancelledError, Exception):
                    await task
            self.hub.remove(conn)
            if conn.listen_room_id is not None:
                with suppress(Exception):
                    await listen_service.on_ws_leave_cleanup(
                        self.redis, self.hub, conn.user_id, conn.listen_room_id
                    )
            await self.presence.remove(conn.user_id, conn.id)
            with suppress(Exception):
                await self._announce()
            with suppress(RuntimeError, OSError):
                await self.websocket.close(code=conn.close_code or 1000)

    async def _receive(self) -> None:
        conn = self.connection
        while not conn.closing.is_set():
            try:
                message = await asyncio.wait_for(self.websocket.receive(), IDLE_TIMEOUT_SECONDS)
            except TimeoutError:
                conn.close(CLOSE_IDLE)
                return
            if message["type"] == "websocket.disconnect":
                conn.close(1000)
                return
            text = message.get("text")
            if text is None:
                conn.close(CLOSE_UNSUPPORTED)
                return
            if len(text.encode("utf-8")) > MAX_FRAME_BYTES:
                conn.close(CLOSE_TOO_BIG)
                return
            try:
                command = COMMAND.validate_json(text)
            except ValidationError:
                conn.close(CLOSE_POLICY)
                return
            # Steering has its own budget (8 a second), so a swim can't trip the
            # general one; everything else counts against the general one.
            limited = (
                self._steering_exceeded()
                if isinstance(command, GameInput)
                else self._rate_exceeded()
            )
            if limited:
                log.warning("realtime_rate_limited", connection=conn.id)
                conn.close(CLOSE_RATE_LIMITED)
                return
            await self._handle(command)

    async def _send(self) -> None:
        conn = self.connection
        while True:
            while not conn.outbound.empty():
                await self._write(conn.outbound.get_nowait())
            if conn.closing.is_set():
                return
            getter = asyncio.ensure_future(conn.outbound.get())
            closing = asyncio.ensure_future(conn.closing.wait())
            try:
                await asyncio.wait({getter, closing}, return_when=asyncio.FIRST_COMPLETED)
            finally:
                closing.cancel()
                if not getter.done():
                    getter.cancel()
            if not getter.cancelled():
                await self._write(getter.result())

    async def _write(self, message: dict[str, Any]) -> None:
        await self.websocket.send_text(json.dumps(message, separators=(",", ":")))

    async def _keepalive(self) -> None:
        conn = self.connection
        last_check = time.monotonic()
        while not conn.closing.is_set():
            with suppress(TimeoutError):
                await asyncio.wait_for(conn.closing.wait(), REFRESH_SECONDS)
            if conn.closing.is_set():
                return
            await self._store_presence()
            if time.monotonic() - last_check >= REVALIDATE_SECONDS:
                last_check = time.monotonic()
                await self._revalidate()

    def _rate_exceeded(self) -> bool:
        now = time.monotonic()
        while self._recent and now - self._recent[0] > RATE_WINDOW_SECONDS:
            self._recent.popleft()
        self._recent.append(now)
        return len(self._recent) > RATE_MAX_MESSAGES

    def _steering_exceeded(self) -> bool:
        now = time.monotonic()
        while self._steering and now - self._steering[0] > 1.0:
            self._steering.popleft()
        self._steering.append(now)
        return len(self._steering) > GAME_INPUT_PER_SECOND

    # --- commands --------------------------------------------------------------------------------

    async def _handle(self, command: Any) -> None:
        conn = self.connection
        if isinstance(command, Ping):
            conn.send(event("pong"))
        elif isinstance(command, Visibility):
            if conn.visible != command.visible:
                conn.visible = command.visible
                await self._store_presence()
                await self._announce()
        elif isinstance(command, DuoJoin):
            await self._join(command.duo_id)
        elif isinstance(command, DuoLeave):
            left_room = conn.room is not None and conn.room[0] == command.duo_id
            if conn.leave_duo(command.duo_id) and left_room:
                await self._store_presence()
                await self._announce([command.duo_id])
        elif isinstance(command, RoomEnter):
            await self._enter(command.duo_id, command.room, command.activity)
        elif isinstance(command, Typing):
            await self._typing(command.duo_id)
        elif isinstance(command, TypingStopped):
            await self._typing_stopped(command.duo_id)
        elif isinstance(command, MovieReaction):
            await self._movie_reaction(command)
        elif isinstance(command, MediaCommandMessage):
            await self._media(command)
        elif isinstance(command, GameReady):
            await self._game_ready(command)
        elif isinstance(command, GameInput):
            await self._game_input(command)
        elif isinstance(command, GameLeave):
            await self._game_leave(command)
        elif isinstance(command, CampusGameAction):
            await self._campus_game_action(command)
        elif isinstance(command, CampusGameSync):
            await self._campus_game_sync(command)
        elif isinstance(command, ListenEnter):
            await self._listen_enter(command)
        elif isinstance(command, ListenLeave):
            await self._listen_leave(command)
        elif isinstance(command, RoomLeave) and conn.room == (command.duo_id, command.room):
            conn.room = None
            conn.activity = None
            await self._store_presence()
            await self._announce([command.duo_id])

    async def _allowed(self, duo_id: uuid.UUID, command: str) -> tuple[int, uuid.UUID] | None:
        """(version, partner) if the student may use this Duo now; else tells them why."""
        try:
            async with self.app.state.db.session() as db:
                match, partner = await member_duo(db, self.connection.user_id, duo_id)
                return match.version, partner
        except AppError as error:
            self.connection.leave_duo(duo_id)
            self.connection.send(
                event("error", code=error.code, command=command, duoId=str(duo_id))
            )
            return None

    async def _join(self, duo_id: uuid.UUID) -> None:
        allowed = await self._allowed(duo_id, "duo:join")
        if allowed is None:
            return
        version, partner = allowed
        self.connection.duos.add(duo_id)
        self.connection.send(event("duo:joined", duoId=str(duo_id), version=version))
        now = await self.presence.of(partner, duo_id)
        self.connection.send(
            event(
                "presence:update",
                duoId=str(duo_id),
                state=now.state,
                room=now.room,
                activity=await self._shown_activity(duo_id, now.activity),
            )
        )

    async def _enter(
        self, duo_id: uuid.UUID, room: str, activity: ActivityKind | None = None
    ) -> None:
        conn = self.connection
        if activity is not None and (
            activity not in ACTIVITY_ROOM or ACTIVITY_ROOM[activity].value != room
        ):
            # A game from another room (or in none) is not the protocol, like an unknown game.
            conn.close(CLOSE_POLICY)
            return
        if duo_id not in conn.duos:
            conn.send(
                event("error", code="duo_not_joined", command="room:enter", duoId=str(duo_id))
            )
            return
        if await self._allowed(duo_id, "room:enter") is None:
            return
        before = conn.room
        conn.room = (duo_id, room)
        conn.activity = activity
        await self._store_presence()
        affected = [duo_id]
        if before is not None and before[0] != duo_id:
            affected.append(before[0])
        await self._announce(affected)

    async def _typing(self, duo_id: uuid.UUID) -> None:
        """Passes "typing" on to the other member, at most every few seconds; never stored."""
        conn = self.connection
        if duo_id not in conn.duos:
            return
        now = time.monotonic()
        if now - self._typed.get(duo_id, float("-inf")) < TYPING_EVERY_SECONDS:
            return
        self._typed[duo_id] = now
        if await self._allowed(duo_id, "typing") is None:
            return
        with suppress(Exception):  # typing is best effort
            await to_duo(
                self.redis, duo_id, event("typing", duoId=str(duo_id)), except_user=conn.user_id
            )

    async def _typing_stopped(self, duo_id: uuid.UUID) -> None:
        """Passes on that typing stopped, if it was said to have started. The next
        "typing" then goes straight through instead of waiting out the limit."""
        conn = self.connection
        if duo_id not in conn.duos or self._typed.pop(duo_id, None) is None:
            return
        with suppress(Exception):  # typing is best effort
            await to_duo(
                self.redis,
                duo_id,
                event("typing:stop", duoId=str(duo_id)),
                except_user=conn.user_id,
            )

    async def _movie_reaction(self, command: MovieReaction) -> None:
        """Floats an emoji up the other member's screen; never stored."""
        conn = self.connection
        if command.duo_id not in conn.duos:
            return
        if await self._allowed(command.duo_id, "movie:reaction") is None:
            return
        with suppress(Exception):  # a reaction is best effort, like typing
            await to_duo(
                self.redis,
                command.duo_id,
                event("movie:reaction", duoId=str(command.duo_id), emoji=command.emoji),
                except_user=conn.user_id,
            )

    # --- Swim Team (After dark, live) ------------------------------------------------------------

    def _game_error(self, code: str, command: str, duo_id: uuid.UUID) -> None:
        self.connection.send(event("error", code=code, command=command, duoId=str(duo_id)))

    async def _game_ready(self, command: GameReady) -> None:
        """This phone is on the game screen and ready. Once both are (within
        ``READY_SECONDS``), both get one ``game:start``, three seconds ahead."""
        conn = self.connection
        if command.duo_id not in conn.duos:
            self._game_error("duo_not_joined", "game:ready", command.duo_id)
            return
        # Ready comes from the game screen: the student is in the Duo's games room.
        if conn.room != (command.duo_id, "games"):
            self._game_error("not_in_game", "game:ready", command.duo_id)
            return
        allowed = await self._allowed(command.duo_id, "game:ready")
        if allowed is None:
            return
        _version, partner = allowed
        async with self.app.state.db.session() as db:
            run = await db.scalar(
                select(ActivityRun).where(
                    ActivityRun.id == command.run_id,
                    ActivityRun.match_id == command.duo_id,
                    ActivityRun.kind == ActivityKind.SWIM_TEAM,
                    ActivityRun.status != ActivityRunStatus.COMPLETED,
                )
            )
            if run is None:
                self._game_error("run_not_found", "game:ready", command.duo_id)
                return
            if not await after_dark.both_on(db, command.duo_id):
                self._game_error("after_dark_off", "game:ready", command.duo_id)
                return
            # This phone already sent its result: its swim is over, and an old start
            # handed back now would only swim nothing (and send 0 m).
            submitted = await db.scalar(
                select(ActivityAnswer.run_id).where(
                    ActivityAnswer.run_id == run.id,
                    ActivityAnswer.user_id == conn.user_id,
                    ActivityAnswer.round_key == swim_rules.ROUND,
                )
            )
            if submitted is not None:
                self._game_error("already_submitted", "game:ready", command.duo_id)
                return
            seed = int(run.content["seed"])
        members = (conn.user_id, partner)
        self._seats[command.run_id] = _Seat(command.duo_id, members, partner, time.monotonic())
        now = datetime.now(UTC)
        # A phone coming back (a reconnect, however long after): the swim already
        # started, so it gets that start, alone, whatever became of the ready keys.
        under_way = await swim_state.started(self.redis, command.run_id)
        if under_way is not None:
            conn.send(
                event(
                    "game:start",
                    duoId=str(command.duo_id),
                    runId=str(command.run_id),
                    seed=under_way["seed"],
                    startAt=under_way["startAt"],
                    serverTime=now.isoformat(),
                )
            )
            return
        await swim_state.mark_ready(self.redis, command.run_id, conn.user_id)
        if not await swim_state.all_ready(self.redis, command.run_id, members):
            return
        began, fresh = await swim_state.start(
            self.redis,
            command.run_id,
            seed,
            now + timedelta(seconds=swim_state.START_DELAY_SECONDS),
        )
        envelope = event(
            "game:start",
            duoId=str(command.duo_id),
            runId=str(command.run_id),
            seed=began["seed"],
            startAt=began["startAt"],
            serverTime=now.isoformat(),
        )
        # Started now: both hear it. Started already (a phone came back): only this one.
        await to_users(self.redis, list(members) if fresh else [conn.user_id], envelope)

    async def _seat(self, command: GameInput | GameLeave) -> _Seat | None:
        seat = self._seats.get(command.run_id)
        # Only while still in the Duo: one that ended (unmatched, blocked) leaves it at once.
        if (
            seat is None
            or seat.duo_id != command.duo_id
            or command.duo_id not in self.connection.duos
        ):
            self._seats.pop(command.run_id, None)
            self._game_error("game_not_started", command.type, command.duo_id)
            return None
        if time.monotonic() - seat.checked >= AFTER_DARK_RECHECK_SECONDS:
            # Still members who may interact, and After dark still on for both.
            if await self._allowed(command.duo_id, command.type) is None:
                self._seats.pop(command.run_id, None)
                return None
            async with self.app.state.db.session() as db:
                on = await after_dark.both_on(db, command.duo_id)
            if not on:
                self._seats.pop(command.run_id, None)
                self._game_error("after_dark_off", command.type, command.duo_id)
                return None
            seat.checked = time.monotonic()
        return seat

    async def _game_input(self, command: GameInput) -> None:
        """A steer, passed to the other phone with the server's time. Not stored."""
        seat = await self._seat(command)
        if seat is None:
            return
        if await swim_state.started(self.redis, command.run_id) is None:
            self._game_error("game_not_started", "game:input", command.duo_id)
            return
        await to_users(
            self.redis,
            [seat.partner],
            event(
                "game:input",
                duoId=str(command.duo_id),
                runId=str(command.run_id),
                tick=command.tick,
                steer=command.steer,
                serverTime=datetime.now(UTC).isoformat(),
            ),
        )

    async def _game_leave(self, command: GameLeave) -> None:
        """This phone left the swim: it's over for the other one too."""
        seat = self._seats.pop(command.run_id, None)
        if seat is None or seat.duo_id != command.duo_id:
            return
        await swim_state.clear(self.redis, command.run_id, seat.members)
        await to_users(
            self.redis,
            [seat.partner],
            event(
                "game:ended", duoId=str(command.duo_id), runId=str(command.run_id), reason="left"
            ),
        )

    async def _campus_game_action(self, command: CampusGameAction) -> None:
        conn = self.connection
        try:
            async with self.app.state.db.session() as db:
                out = await campus_games_service.perform_action(
                    db,
                    self.redis,
                    self.app.state.media_urls,
                    self.app.state.rate_limiter,
                    conn.user_id,
                    command.room_id,
                    command.action,
                    command.payload,
                )
            conn.send(
                event(
                    "campus_game:room",
                    room=out.model_dump(mode="json", by_alias=True),
                )
            )
        except AppError as error:
            conn.send(
                event(
                    "error",
                    code=error.code,
                    command="campus_game:action",
                    roomId=str(command.room_id),
                )
            )

    async def _campus_game_sync(self, command: CampusGameSync) -> None:
        conn = self.connection
        try:
            async with self.app.state.db.session() as db:
                out = await campus_games_service.get_room(
                    db,
                    self.redis,
                    self.app.state.media_urls,
                    conn.user_id,
                    command.room_id,
                )
            conn.send(
                event(
                    "campus_game:room",
                    room=out.model_dump(mode="json", by_alias=True),
                )
            )
        except AppError as error:
            conn.send(
                event(
                    "error",
                    code=error.code,
                    command="campus_game:sync",
                    roomId=str(command.room_id),
                )
            )

    async def _listen_enter(self, command: ListenEnter) -> None:
        conn = self.connection
        previous = conn.listen_room_id
        try:
            # Verify room membership before attaching this socket to the room.
            await listen_service.get_room(
                self.redis, self.app.state.settings, conn.user_id, command.room_id
            )
            conn.listen_room_id = command.room_id
            if previous is not None and previous != command.room_id:
                await listen_service.on_ws_leave_cleanup(
                    self.redis, self.hub, conn.user_id, previous
                )
            room = await listen_service.set_participant_connected(
                self.redis, conn.user_id, command.room_id, connected=True
            )
            if room is not None:
                conn.send(
                    event(
                        "listen:room:updated",
                        roomId=str(room.room_id),
                        version=room.playback.version,
                        room=room.model_dump(mode="json", by_alias=True),
                    )
                )
        except AppError as error:
            conn.send(
                event(
                    "error",
                    code=error.code,
                    command="listen:enter",
                    roomId=str(command.room_id),
                )
            )

    async def _listen_leave(self, command: ListenLeave) -> None:
        conn = self.connection
        if conn.listen_room_id == command.room_id:
            conn.listen_room_id = None
            await listen_service.on_ws_leave_cleanup(
                self.redis, self.hub, conn.user_id, command.room_id
            )

    async def _media(self, command: MediaCommandMessage) -> None:
        """Shared playback, applied by the server; both members hear ``media:state``."""
        conn = self.connection
        if command.duo_id not in conn.duos:
            conn.send(
                event(
                    "error",
                    code="duo_not_joined",
                    command="media:command",
                    duoId=str(command.duo_id),
                )
            )
            return
        try:
            async with self.app.state.db.session() as db:
                await rooms_service.command(
                    db,
                    conn.user_id,
                    command.duo_id,
                    MediaKind(command.media),
                    MediaCommand(
                        action=command.action,
                        position_ms=command.position_ms,
                        item_id=command.item_id,
                        from_item_id=command.from_item_id,
                    ),
                )
        except AppError as error:
            if error.status in (404, 410):
                conn.leave_duo(command.duo_id)
            conn.send(
                event("error", code=error.code, command="media:command", duoId=str(command.duo_id))
            )

    # --- presence and checks ---------------------------------------------------------------------

    async def _store_presence(self) -> None:
        conn = self.connection
        await self.presence.put(
            conn.user_id,
            conn.id,
            ConnectionPresence(
                visible=conn.visible,
                duo_id=conn.room[0] if conn.room else None,
                room=conn.room[1] if conn.room else None,
                activity=conn.activity if conn.room else None,
            ),
        )

    async def _shown_activity(self, duo_id: uuid.UUID, activity: str | None) -> str | None:
        """The game a member is in, as presence may name it: an After dark game is
        left unnamed while either member has it off (they're just "in the games")."""
        if activity is None:
            return None
        if activity not in AFTER_DARK_VALUES:
            return activity
        async with self.app.state.db.session() as db:
            shown = await after_dark.both_on(db, duo_id)
        return activity if shown else None

    async def _announce(self, duos: list[uuid.UUID] | None = None) -> None:
        """Tells the other member of each of the student's Duos where they are now."""
        user_id = self.connection.user_id
        if duos is None:
            async with self.app.state.db.session() as db:
                duos = list(
                    (
                        await db.scalars(
                            select(Match.id).where(
                                Match.status == MatchStatus.ACTIVE,
                                or_(Match.user_low_id == user_id, Match.user_high_id == user_id),
                            )
                        )
                    ).all()
                )
        for duo_id in duos:
            now = await self.presence.of(user_id, duo_id)
            try:
                await to_duo(
                    self.redis,
                    duo_id,
                    event(
                        "presence:update",
                        duoId=str(duo_id),
                        state=now.state,
                        room=now.room,
                        activity=await self._shown_activity(duo_id, now.activity),
                    ),
                    except_user=user_id,
                )
            except Exception:  # presence is best effort; the app shows "offline"
                log.warning("presence_publish_failed")
                return

    async def _revalidate(self) -> None:
        conn = self.connection
        async with self.app.state.db.session() as db:
            live = await session_is_live(db, conn.session_id, self.app.state.settings)
        if not live:
            conn.send(event("session:revoked"))
            conn.close(CLOSE_UNAUTHORIZED)
            return
        for duo_id in list(conn.duos):
            await self._allowed(duo_id, "duo:join")
