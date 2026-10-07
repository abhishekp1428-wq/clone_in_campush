"""Shared playback: what the Duo's music and film are doing, as the server says.

A state is (item, playing, position at ``effective_at``, version). The server
stamps every change with its own clock and the next version, under the state's
row lock, so commands from both members apply one at a time and the highest
version is always the newest. Nobody's device clock is trusted: a member
compares ``serverTime`` with their own to place ``effective_at``.

While playing, the position moves on with the clock; it never passes the end
of the track or screening.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, conflict, not_found, unprocessable
from app.db.enums import MediaKind
from app.db.models import DuoMediaState, DuoQueueItem
from app.infra.outbox import emit
from app.modules.rooms import music
from app.modules.rooms.catalogue import CATALOGUE
from app.modules.rooms.schemas import MediaCommand, MediaStateOut

MEDIA_CHANGED = "media.changed"


def action_invalid(reason: str) -> AppError:
    return unprocessable("media_command_invalid", "That doesn't work here.", {"action": reason})


async def _state(
    db: AsyncSession, match_id: uuid.UUID, media: MediaKind, *, lock: bool
) -> DuoMediaState:
    await db.execute(
        insert(DuoMediaState)
        .values(
            match_id=match_id,
            media=media,
            playing=False,
            position_ms=0,
            effective_at=datetime.now(UTC),
            version=1,
        )
        .on_conflict_do_nothing(index_elements=[DuoMediaState.match_id, DuoMediaState.media])
    )
    query = select(DuoMediaState).where(
        DuoMediaState.match_id == match_id, DuoMediaState.media == media
    )
    state = await db.scalar(query.with_for_update() if lock else query)
    assert state is not None
    return state


async def states(db: AsyncSession, match_id: uuid.UUID) -> tuple[DuoMediaState, DuoMediaState]:
    """The Duo's music and film states (made on first use; the music cues the
    first song in the queue)."""
    await music.ensure_queue(db, match_id)
    tune = await _state(db, match_id, MediaKind.MUSIC, lock=False)
    if tune.queue_item_id is None:
        first = (await music.queue(db, match_id))[:1]
        if first:
            tune = await _state(db, match_id, MediaKind.MUSIC, lock=True)
            tune.queue_item_id = tune.queue_item_id or first[0].id
    film = await _state(db, match_id, MediaKind.MOVIE, lock=False)
    return tune, film


async def _length(db: AsyncSession, state: DuoMediaState) -> int:
    """How long the current track or screening is (0: nothing chosen)."""
    if state.media is MediaKind.MOVIE:
        film = CATALOGUE.films.get(state.movie_id or "")
        return film.screening_ms if film else 0
    if state.queue_item_id is None:
        return 0
    track_id = await db.scalar(
        select(DuoQueueItem.track_id).where(DuoQueueItem.id == state.queue_item_id)
    )
    track = CATALOGUE.tracks.get(track_id or "")
    return track.duration_ms if track else 0


def position_at(state: DuoMediaState, length_ms: int, now: datetime) -> int:
    position = state.position_ms
    if state.playing:
        position += int((now - state.effective_at).total_seconds() * 1000)
    return max(0, min(position, length_ms))


def view(state: DuoMediaState, viewer: uuid.UUID, now: datetime | None = None) -> MediaStateOut:
    by = state.updated_by_id
    return MediaStateOut(
        media=state.media,
        item_id=state.queue_item_id,
        movie_id=state.movie_id,
        playing=state.playing,
        position_ms=state.position_ms,
        effective_at=state.effective_at,
        version=state.version,
        updated_by=None if by is None else ("me" if by == viewer else "them"),
        server_time=now or datetime.now(UTC),
    )


def _changed(
    db: AsyncSession, state: DuoMediaState, actor: uuid.UUID | None, now: datetime
) -> None:
    state.effective_at = now
    state.version += 1
    state.updated_by_id = actor
    emit(db, MEDIA_CHANGED, {"duoId": str(state.match_id), "media": state.media.value})


async def command(
    db: AsyncSession,
    match_id: uuid.UUID,
    media: MediaKind,
    actor: uuid.UUID,
    cmd: MediaCommand,
) -> tuple[DuoMediaState, bool]:
    """Applies one command; returns the state and whether it changed (a ``next``
    for a track that has already moved on changes nothing). The caller commits."""
    if media is MediaKind.MUSIC:
        await states(db, match_id)  # the queue and the first song exist
        if cmd.action == "clear":
            raise action_invalid("not_for_music")
    elif cmd.action in ("select", "next"):
        raise action_invalid("not_for_film")
    state = await _state(db, match_id, media, lock=True)
    now = datetime.now(UTC)
    length = await _length(db, state)
    current = position_at(state, length, now)

    def clamp(position: int | None, fallback: int) -> int:
        return max(0, min(fallback if position is None else position, length))

    if cmd.action in ("play", "pause", "seek"):
        if length == 0:
            raise conflict("nothing_to_play", "Choose something first.")
        if cmd.action == "seek" and cmd.position_ms is None:
            raise action_invalid("needs_position")
        state.position_ms = clamp(cmd.position_ms, current)
        if cmd.action != "seek":
            state.playing = cmd.action == "play"
    elif cmd.action == "select":
        if cmd.item_id is None:
            raise action_invalid("needs_item")
        item = await db.scalar(
            select(DuoQueueItem).where(
                DuoQueueItem.id == cmd.item_id, DuoQueueItem.match_id == match_id
            )
        )
        if item is None:
            raise not_found("queue_item_not_found", "That song isn't in your queue.")
        state.queue_item_id = item.id
        state.position_ms = 0
    elif cmd.action == "next":
        if cmd.from_item_id is None:
            raise action_invalid("needs_from_item")
        if cmd.from_item_id != state.queue_item_id:
            return state, False  # the other member's "next" got there first
        items = await music.queue(db, match_id)
        ids = [item.id for item in items]
        at = ids.index(state.queue_item_id) if state.queue_item_id in ids else -1
        if at + 1 < len(ids):
            state.queue_item_id = ids[at + 1]
        else:
            # The end of the queue: back to the first song, paused.
            state.queue_item_id = ids[0] if ids else None
            state.playing = False
        state.position_ms = 0
    else:  # clear: pick another film
        state.movie_id = None
        state.playing = False
        state.position_ms = 0
    _changed(db, state, actor, now)
    return state, True


async def set_movie(
    db: AsyncSession, match_id: uuid.UUID, movie_id: str, actor: uuid.UUID
) -> DuoMediaState:
    """The film the two chose (a movie pick): cued at the start, paused. The caller commits."""
    state = await _state(db, match_id, MediaKind.MOVIE, lock=True)
    state.movie_id = movie_id
    state.playing = False
    state.position_ms = 0
    _changed(db, state, actor, datetime.now(UTC))
    return state
