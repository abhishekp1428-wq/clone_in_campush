"""Duo room DTOs (DU4 to DU11): invitations, the music queue, reactions and the
shared media state.

Everything is relative to the student reading it: ``from`` / ``addedBy`` /
``updatedBy`` are ``me`` or ``them`` (``null`` for a starter song or a state
nobody has touched yet), never an account id.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import AliasChoices, Field

from app.core.schemas import ApiModel
from app.db.enums import (
    ActivityKind,
    DuoRoom,
    MediaKind,
    SceneReactionKind,
    TrackReactionKind,
)
from app.modules.activities.schemas import MomentOut

Side = Literal["me", "them"]
TrackEmoji = Literal["♥", "✨", "😂", "🔥"]
SceneReaction = Literal["good", "unexpected", "talk"]
# What a sent invitation shows its sender: delivered (sent), seen (pending), or answered.
InvitationView = Literal["sent", "pending", "accepted", "declined", "expired"]

TRACK_EMOJI: dict[TrackReactionKind, TrackEmoji] = {
    TrackReactionKind.HEART: "♥",
    TrackReactionKind.SPARKLES: "✨",
    TrackReactionKind.LAUGH: "😂",
    TrackReactionKind.FIRE: "🔥",
}
TRACK_KIND: dict[str, TrackReactionKind] = {emoji: kind for kind, emoji in TRACK_EMOJI.items()}
SCENE_VALUE: dict[SceneReactionKind, SceneReaction] = {
    SceneReactionKind.GOOD: "good",
    SceneReactionKind.UNEXPECTED: "unexpected",
    SceneReactionKind.TALK: "talk",
}
SCENE_KIND: dict[str, SceneReactionKind] = {value: kind for kind, value in SCENE_VALUE.items()}


# --- invitations -------------------------------------------------------------------------------


class InvitationCreate(ApiModel):
    room: DuoRoom
    activity: ActivityKind | None = None


class InvitationResponse(ApiModel):
    accept: bool


class InvitationOut(ApiModel):
    id: uuid.UUID
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )
    room: DuoRoom
    activity: ActivityKind | None
    status: InvitationView
    created_at: datetime
    responded_at: datetime | None
    expires_at: datetime


# --- music -------------------------------------------------------------------------------------


class QueueAdd(ApiModel):
    track_id: str = Field(max_length=80)


class TrackInfo(ApiModel):
    """A song's words: the catalogue's (the app draws it from the same package), or an
    Epidemic Sound song's."""

    title: str
    artist: str
    duration_ms: int


class QueueItemOut(ApiModel):
    id: uuid.UUID
    track_id: str
    added_by: Side | None
    added_at: datetime
    track: TrackInfo


class TrackReactionSet(ApiModel):
    emoji: TrackEmoji | None


class TrackReactionOut(ApiModel):
    track_id: str
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )
    emoji: TrackEmoji
    at: datetime


class TrackReactionsOut(ApiModel):
    """Both members' reactions to one track, and its moment once both reacted."""

    track_id: str
    reactions: list[TrackReactionOut]
    moment: MomentOut | None


# --- the movie ---------------------------------------------------------------------------------


class SceneReactionCreate(ApiModel):
    movie_id: str = Field(max_length=80)
    reaction: SceneReaction


class SceneReactionOut(ApiModel):
    movie_id: str
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )
    reaction: SceneReaction
    at: datetime


class SceneReactionsOut(ApiModel):
    movie_id: str
    reactions: list[SceneReactionOut]
    moment: MomentOut | None


# --- shared playback ---------------------------------------------------------------------------


class MediaStateOut(ApiModel):
    """Where the Duo's music or film is. While ``playing``, the position moves on
    from ``positionMs`` at ``effectiveAt`` (server time): compare ``serverTime``
    with your clock to know where it is now. Of two states, the higher
    ``version`` is newer."""

    media: MediaKind
    # Music: the queue item; film: the chosen film (null: none yet).
    item_id: uuid.UUID | None
    movie_id: str | None
    playing: bool
    position_ms: int
    effective_at: datetime
    version: int
    updated_by: Side | None
    server_time: datetime


MediaAction = Literal["play", "pause", "seek", "select", "next", "clear"]


class MediaCommand(ApiModel):
    """One change to the shared playback.

    - ``play`` / ``pause``: optionally at ``positionMs`` (where the sender was);
    - ``seek``: to ``positionMs``;
    - ``select`` (music): ``itemId`` from the start;
    - ``next`` (music): after ``fromItemId`` ended (both members may send it; it
      moves on once);
    - ``clear`` (film): pick another film.
    """

    action: MediaAction
    position_ms: int | None = Field(default=None, ge=0, le=24 * 3600 * 1000)
    item_id: uuid.UUID | None = None
    from_item_id: uuid.UUID | None = None


class MediaStatesOut(ApiModel):
    music: MediaStateOut
    movie: MediaStateOut


# --- everything in the rooms -------------------------------------------------------------------


class RoomsOut(ApiModel):
    """A Duo's rooms as the student sees them now (with the Duo snapshot, DU1)."""

    invitations: list[InvitationOut]
    queue: list[QueueItemOut]
    track_reactions: list[TrackReactionOut]
    scene_reactions: list[SceneReactionOut]
    media: MediaStatesOut
