"""A Duo's rooms, for its two members (DU6 to DU11, and the rooms snapshot).

Every call is for the Duo's two members while it's open and they can interact
(``duos.service.member_duo``: 404 for anyone else, 410 once ended). What a
member does here is the Duo's: the other member hears it live (the outbox
events below, turned into realtime events by the gateway).

- **Queue**: a catalogue track, once (adding it again returns it).
- **Track reactions**: one per member per track; the same emoji again takes it
  back. When both have reacted, the "song loved" moment is kept (once).
- **"That scene…"**: one per member per film, for the film being watched; when
  both have, the "movie night" moment is kept (once).
- **Media commands**: play, pause, seek, select, next, clear (``media.py``).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import conflict
from app.core.rate_limit import Limit
from app.db.enums import MediaKind, MomentKind
from app.db.models import DuoMoment, DuoQueueItem, DuoSceneReaction, DuoTrackReaction
from app.infra.outbox import emit
from app.modules.activities.schemas import MomentOut
from app.modules.duos import moments
from app.modules.duos.service import member_duo
from app.modules.rooms import invitations, media, music, tracks
from app.modules.rooms.catalogue import CATALOGUE
from app.modules.rooms.schemas import (
    SCENE_KIND,
    SCENE_VALUE,
    TRACK_EMOJI,
    TRACK_KIND,
    MediaCommand,
    MediaStatesOut,
    QueueItemOut,
    RoomsOut,
    SceneReaction,
    SceneReactionOut,
    SceneReactionsOut,
    TrackEmoji,
    TrackReactionOut,
    TrackReactionsOut,
)

TRACK_REACTION = "track.reaction"
SCENE_REACTION = "scene.reaction"

READ_LIMIT = Limit("duo-rooms-read", max_hits=120, window_seconds=60)
QUEUE_LIMIT = Limit("duo-queue", max_hits=30, window_seconds=60)
REACT_LIMIT = Limit("duo-room-react", max_hits=60, window_seconds=60)
MEDIA_LIMIT = Limit("duo-media", max_hits=120, window_seconds=60)


def queue_item_out(item: DuoQueueItem, viewer: uuid.UUID) -> QueueItemOut:
    added_by = item.added_by_id
    return QueueItemOut(
        id=item.id,
        track_id=item.track_id,
        added_by=None if added_by is None else ("me" if added_by == viewer else "them"),
        added_at=item.created_at,
        track=tracks.info(item),
    )


def track_reaction_out(reaction: DuoTrackReaction, viewer: uuid.UUID) -> TrackReactionOut:
    return TrackReactionOut(
        track_id=reaction.track_id,
        sender="me" if reaction.user_id == viewer else "them",
        emoji=TRACK_EMOJI[reaction.reaction],
        at=reaction.updated_at,
    )


def scene_reaction_out(reaction: DuoSceneReaction, viewer: uuid.UUID) -> SceneReactionOut:
    return SceneReactionOut(
        movie_id=reaction.movie_id,
        sender="me" if reaction.user_id == viewer else "them",
        reaction=SCENE_VALUE[reaction.reaction],
        at=reaction.created_at,
    )


def moment_out(moment: DuoMoment | None) -> MomentOut | None:
    if moment is None:
        return None
    return MomentOut(id=moment.id, kind=moment.kind, created_at=moment.created_at)


# --- the rooms snapshot ------------------------------------------------------------------------


async def rooms(db: AsyncSession, viewer: uuid.UUID, duo_id: uuid.UUID) -> RoomsOut:
    """Everything shared in the Duo's rooms, as ``viewer`` sees it."""
    match, _partner = await member_duo(db, viewer, duo_id)
    tune, film = await media.states(db, match.id)
    items = await music.queue(db, match.id)
    track_reactions = (
        await db.scalars(
            select(DuoTrackReaction)
            .where(DuoTrackReaction.match_id == match.id)
            .order_by(DuoTrackReaction.updated_at)
        )
    ).all()
    scene_reactions = (
        await db.scalars(
            select(DuoSceneReaction)
            .where(DuoSceneReaction.match_id == match.id)
            .order_by(DuoSceneReaction.created_at)
        )
    ).all()
    invited = await invitations.recent(db, match.id)
    now = datetime.now(UTC)
    result = RoomsOut(
        invitations=[invitations.view(invitation, viewer, now) for invitation in invited],
        queue=[queue_item_out(item, viewer) for item in items],
        track_reactions=[track_reaction_out(r, viewer) for r in track_reactions],
        scene_reactions=[scene_reaction_out(r, viewer) for r in scene_reactions],
        media=MediaStatesOut(
            music=media.view(tune, viewer, now), movie=media.view(film, viewer, now)
        ),
    )
    await db.commit()  # the starter queue and states, made on first look
    return result


async def media_states(db: AsyncSession, viewer: uuid.UUID, duo_id: uuid.UUID) -> MediaStatesOut:
    """Where the music and film are now (DU8: a late joiner starts here)."""
    match, _partner = await member_duo(db, viewer, duo_id)
    tune, film = await media.states(db, match.id)
    now = datetime.now(UTC)
    result = MediaStatesOut(
        music=media.view(tune, viewer, now), movie=media.view(film, viewer, now)
    )
    await db.commit()
    return result


# --- music -------------------------------------------------------------------------------------


async def add_to_queue(
    db: AsyncSession,
    redis: Redis,
    settings: Settings,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    track_id: str,
) -> tuple[QueueItemOut, bool]:
    """The queue item (True: added now; False: it was already queued). A catalogue
    song, or an Epidemic Sound song from a recent search where that's allowed."""
    found = await tracks.find(redis, settings, track_id)
    match, _partner = await member_duo(db, viewer, duo_id)
    added = await music.add_tracks(db, match.id, [(track_id, viewer)], found)
    await media.states(db, match.id)  # an empty queue's first song is cued
    item = await db.scalar(
        select(DuoQueueItem).where(
            DuoQueueItem.match_id == match.id, DuoQueueItem.track_id == track_id
        )
    )
    assert item is not None
    await db.commit()
    return queue_item_out(item, viewer), bool(added)


async def track_reactions(
    db: AsyncSession, match_id: uuid.UUID, viewer: uuid.UUID, track_id: str
) -> TrackReactionsOut:
    rows = (
        await db.scalars(
            select(DuoTrackReaction).where(
                DuoTrackReaction.match_id == match_id, DuoTrackReaction.track_id == track_id
            )
        )
    ).all()
    return TrackReactionsOut(
        track_id=track_id,
        reactions=[track_reaction_out(row, viewer) for row in rows],
        moment=moment_out(await moments.kept(db, match_id, f"song:{track_id}")),
    )


async def react_to_track(
    db: AsyncSession,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    track_id: str,
    emoji: TrackEmoji | None,
) -> TrackReactionsOut:
    match, _partner = await member_duo(db, viewer, duo_id)
    queued = await db.scalar(
        select(DuoQueueItem.id).where(
            DuoQueueItem.match_id == match.id, DuoQueueItem.track_id == track_id
        )
    )
    if track_id not in CATALOGUE.tracks and queued is None:
        raise tracks.unknown_track()
    if emoji is None:
        await db.execute(
            delete(DuoTrackReaction).where(
                DuoTrackReaction.match_id == match.id,
                DuoTrackReaction.track_id == track_id,
                DuoTrackReaction.user_id == viewer,
            )
        )
    else:
        kind = TRACK_KIND[emoji]
        await db.execute(
            insert(DuoTrackReaction)
            .values(match_id=match.id, track_id=track_id, user_id=viewer, reaction=kind)
            .on_conflict_do_update(
                index_elements=[
                    DuoTrackReaction.match_id,
                    DuoTrackReaction.track_id,
                    DuoTrackReaction.user_id,
                ],
                set_={"reaction": kind, "updated_at": func.now()},
            )
        )
        both = await db.scalar(
            select(func.count())
            .select_from(DuoTrackReaction)
            .where(DuoTrackReaction.match_id == match.id, DuoTrackReaction.track_id == track_id)
        )
        if both == 2:
            await moments.keep(db, match.id, MomentKind.SONG_LOVED, f"song:{track_id}")
    emit(db, TRACK_REACTION, {"duoId": str(match.id), "trackId": track_id, "by": str(viewer)})
    result = await track_reactions(db, match.id, viewer, track_id)
    await db.commit()
    return result


# --- the movie ---------------------------------------------------------------------------------


async def scene_reactions(
    db: AsyncSession, match_id: uuid.UUID, viewer: uuid.UUID, movie_id: str
) -> SceneReactionsOut:
    rows = (
        await db.scalars(
            select(DuoSceneReaction).where(
                DuoSceneReaction.match_id == match_id, DuoSceneReaction.movie_id == movie_id
            )
        )
    ).all()
    return SceneReactionsOut(
        movie_id=movie_id,
        reactions=[scene_reaction_out(row, viewer) for row in rows],
        moment=moment_out(await moments.kept(db, match_id, f"scene:{movie_id}")),
    )


async def react_to_scene(
    db: AsyncSession,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    movie_id: str,
    reaction: SceneReaction,
) -> SceneReactionsOut:
    """ "That scene…", for the film the two are watching."""
    match, _partner = await member_duo(db, viewer, duo_id)
    _tune, film = await media.states(db, match.id)
    if film.movie_id != movie_id:
        raise conflict("not_watching", "That isn't the film you're watching.")
    kind = SCENE_KIND[reaction]
    await db.execute(
        insert(DuoSceneReaction)
        .values(match_id=match.id, movie_id=movie_id, user_id=viewer, reaction=kind)
        .on_conflict_do_update(
            index_elements=[
                DuoSceneReaction.match_id,
                DuoSceneReaction.movie_id,
                DuoSceneReaction.user_id,
            ],
            set_={"reaction": kind},
        )
    )
    both = await db.scalar(
        select(func.count())
        .select_from(DuoSceneReaction)
        .where(DuoSceneReaction.match_id == match.id, DuoSceneReaction.movie_id == movie_id)
    )
    if both == 2:
        await moments.keep(db, match.id, MomentKind.MOVIE_NIGHT, f"scene:{movie_id}")
    emit(db, SCENE_REACTION, {"duoId": str(match.id), "movieId": movie_id, "by": str(viewer)})
    result = await scene_reactions(db, match.id, viewer, movie_id)
    await db.commit()
    return result


# --- shared playback ---------------------------------------------------------------------------


async def command(
    db: AsyncSession,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    which: MediaKind,
    cmd: MediaCommand,
) -> MediaStatesOut:
    """One play / pause / seek / select / next / clear, for both members."""
    match, _partner = await member_duo(db, viewer, duo_id)
    await media.command(db, match.id, which, viewer, cmd)
    await db.commit()
    tune, film = await media.states(db, match.id)
    now = datetime.now(UTC)
    result = MediaStatesOut(
        music=media.view(tune, viewer, now), movie=media.view(film, viewer, now)
    )
    await db.commit()
    return result
