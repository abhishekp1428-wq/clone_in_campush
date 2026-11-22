"""The realtime protocol: what the app may send, what the server sends, and the limits.

Every frame is one JSON object with a ``type``. The app sends commands:

- ``{"type": "ping"}``: keeps the connection alive (every 25 s); answered ``pong``.
- ``{"type": "visibility", "visible": false}``: the app went to the background (or back).
- ``{"type": "duo:join", "duoId": …}`` / ``{"type": "duo:leave", "duoId": …}``: the
  Duo screen opened or closed. Joining is authorised like ``GET /v1/duos/{id}``.
- ``{"type": "room:enter", "duoId": …, "room": "music"}`` / ``room:leave``: which room
  of a joined Duo the student is in, and optionally ``activity``, the game there. A
  game that isn't that room's (or isn't a game) breaks the protocol (closes 1008).
- ``{"type": "typing", "duoId": …}``: the student is typing in a joined Duo's chat
  (sent at most every 3 s; passed on to the other member, never stored).
- ``{"type": "typing:stop", "duoId": …}``: the student stopped (emptied the box,
  paused, sent it, or left), so the dots go at once rather than fading.
- ``{"type": "movie:reaction", "duoId": …, "emoji": …}``: a reaction during a
  screening, passed on to the other member and never stored.

The server sends events, each with the server's time ``at``:

- ``ready`` (connected), ``pong``;
- ``duo:joined`` (with the Duo's ``version``) or ``error`` (``code``, the command's
  ``type`` and ``duoId``) in answer to a join;
- ``presence:update``: the other member's presence in a Duo (never one's own);
- ``match:new`` (to the person who was liked back), ``duo:ended`` (to both members,
  without a reason), ``session:revoked`` (then the connection closes with 4401);
- ``typing``, ``typing:stop``, ``message:new``, ``message:reaction``,
  ``message:read`` (Phase 13); ``movie:reaction`` (the emoji, to the other member);
- Campus: ``campus:post:likes`` (to a post's author: the new count, never who),
  ``campus:invite`` / ``campus:invite:cancelled`` (to the author asked to play),
  ``campus:invite:declined`` (to the inviter), ``campus:game:started`` and
  ``campus:game:updated`` (to both players: re-read the game).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import Field, TypeAdapter

from app.core.schemas import ApiModel
from app.db.enums import ActivityKind

MAX_FRAME_BYTES = 4096
RATE_WINDOW_SECONDS = 10.0
RATE_MAX_MESSAGES = 60
IDLE_TIMEOUT_SECONDS = 75.0
OUTBOUND_QUEUE = 256
MAX_CONNECTIONS_PER_USER = 10
REVALIDATE_SECONDS = 60.0
TYPING_EVERY_SECONDS = 3.0

# Close codes (4000 to 4999 are the application's; the app decides what to do by them).
CLOSE_UNAUTHORIZED = 4401  # not signed in, signed out, or the account was restricted: sign in
CLOSE_FORBIDDEN = 4403  # signed in but not allowed (no verified college, no live check)
CLOSE_IDLE = 4408  # nothing heard for too long: reconnect
CLOSE_TOO_MANY_CONNECTIONS = 4409
CLOSE_RATE_LIMITED = 4429
CLOSE_GOING_AWAY = 1001  # the server is stopping: reconnect
CLOSE_UNSUPPORTED = 1003  # a binary frame
CLOSE_POLICY = 1008  # not the protocol
CLOSE_TOO_BIG = 1009
CLOSE_TRY_LATER = 1013  # this connection fell too far behind: reconnect

RoomId = Literal["music", "movie", "games", "questions", "hangout", "campus", "moments"]
PresenceState = Literal["online", "in_activity", "away", "offline"]
MovieEmoji = Literal["😂", "❤️", "😮"]


class Ping(ApiModel):
    type: Literal["ping"]


class Visibility(ApiModel):
    type: Literal["visibility"]
    visible: bool


class DuoJoin(ApiModel):
    type: Literal["duo:join"]
    duo_id: uuid.UUID


class DuoLeave(ApiModel):
    type: Literal["duo:leave"]
    duo_id: uuid.UUID


class RoomEnter(ApiModel):
    type: Literal["room:enter"]
    duo_id: uuid.UUID
    room: RoomId
    activity: ActivityKind | None = None


class RoomLeave(ApiModel):
    type: Literal["room:leave"]
    duo_id: uuid.UUID
    room: RoomId


class Typing(ApiModel):
    type: Literal["typing"]
    duo_id: uuid.UUID


class TypingStopped(ApiModel):
    type: Literal["typing:stop"]
    duo_id: uuid.UUID


class MovieReaction(ApiModel):
    type: Literal["movie:reaction"]
    duo_id: uuid.UUID
    emoji: MovieEmoji


class MediaCommandMessage(ApiModel):
    """Play, pause, seek, select, next or clear (as ``POST …/media/{media}/commands``).
    The result reaches both members as ``media:state``."""

    type: Literal["media:command"]
    duo_id: uuid.UUID
    media: Literal["music", "movie"]
    action: Literal["play", "pause", "seek", "select", "next", "clear"]
    position_ms: int | None = Field(default=None, ge=0, le=24 * 3600 * 1000)
    item_id: uuid.UUID | None = None
    from_item_id: uuid.UUID | None = None


Command = Annotated[
    Ping
    | Visibility
    | DuoJoin
    | DuoLeave
    | RoomEnter
    | RoomLeave
    | Typing
    | TypingStopped
    | MovieReaction
    | MediaCommandMessage,
    Field(discriminator="type"),
]
COMMAND: TypeAdapter[Command] = TypeAdapter(Command)


def event(event_type: str, *, at: datetime | None = None, **fields: Any) -> dict[str, Any]:
    """A server event: its type, the given fields (camelCase already) and ``at``, when
    it happened (now, unless given)."""
    return {"type": event_type, **fields, "at": (at or datetime.now(UTC)).isoformat()}
