"""A Duo's rooms (DU4 to DU11): invitations, the music queue and reactions,
"That scene…", and shared play/pause/seek.

Every endpoint needs a verified student who is one of the Duo's two members,
while it's open (404 otherwise; 410 once it ended). Live play/pause also goes
over the socket (``media:command``); these endpoints do the same.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, problem_doc
from app.core.origin import require_trusted_origin
from app.db.enums import MediaKind
from app.modules.auth.deps import RateLimiterDep
from app.modules.rooms import invitations, service
from app.modules.rooms.engine_client import MusicEngineClient
from app.modules.rooms.schemas import (
    InvitationCreate,
    InvitationOut,
    InvitationResponse,
    MediaCommand,
    MediaStatesOut,
    MusicBrowseOut,
    MusicPlaybackOut,
    MusicSearchOut,
    QueueAdd,
    QueueItemOut,
    RoomsOut,
    SceneReactionCreate,
    SceneReactionsOut,
    TrackReactionSet,
    TrackReactionsOut,
)
from app.modules.verification.deps import CurrentStudentDep


def get_music_engine_client(settings: SettingsDep) -> MusicEngineClient:
    return MusicEngineClient(settings)


MusicEngineDep = Annotated[MusicEngineClient, Depends(get_music_engine_client)]

router = APIRouter(
    prefix="/duos/{duo_id}",
    tags=["rooms"],
    dependencies=[Depends(require_trusted_origin)],
    responses={**PROBLEM_RESPONSES, **problem_doc(410, "The Duo has ended.")},
)


@router.get("/rooms", response_model=RoomsOut, summary="Everything shared in the Duo's rooms")
async def get_rooms(
    duo_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep, limiter: RateLimiterDep
) -> RoomsOut:
    await limiter.hit(service.READ_LIMIT, str(student.user.id))
    return await service.rooms(db, student.user.id, duo_id)


# --- invitations -------------------------------------------------------------------------------


@router.post(
    "/invitations",
    response_model=InvitationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Invite the other member to a room, or an activity in it (DU4)",
    responses={200: {"description": "Your invitation to that room, still pending"}},
)
async def post_invitation(
    duo_id: uuid.UUID,
    body: InvitationCreate,
    response: Response,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> InvitationOut:
    await limiter.hit(invitations.INVITE_LIMIT, str(student.user.id))
    invitation, created = await invitations.send(db, student.user.id, duo_id, body)
    if not created:
        response.status_code = status.HTTP_200_OK
    return invitation


@router.post(
    "/invitations/{invitation_id}/response",
    response_model=InvitationOut,
    summary="Join (accept) or later (decline) an invitation (DU5)",
    responses=problem_doc(410, "The Duo has ended, or the invitation expired."),
)
async def post_invitation_response(
    duo_id: uuid.UUID,
    invitation_id: uuid.UUID,
    body: InvitationResponse,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> InvitationOut:
    await limiter.hit(invitations.RESPOND_LIMIT, str(student.user.id))
    return await invitations.respond(db, student.user.id, duo_id, invitation_id, body.accept)


@router.post(
    "/invitations/{invitation_id}/seen",
    response_model=InvitationOut,
    summary="The invited member has seen the invitation",
)
async def post_invitation_seen(
    duo_id: uuid.UUID,
    invitation_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> InvitationOut:
    await limiter.hit(invitations.RESPOND_LIMIT, str(student.user.id))
    return await invitations.mark_seen(db, student.user.id, duo_id, invitation_id)


# --- music -------------------------------------------------------------------------------------


@router.get(
    "/music/search", response_model=MusicSearchOut, summary="Search iTunes tracks for the Duo"
)
async def search_music(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    engine: MusicEngineDep,
    limiter: RateLimiterDep,
    q: str = Query(min_length=1, max_length=120),
) -> MusicSearchOut:
    await limiter.hit(service.MUSIC_SEARCH_LIMIT, str(student.user.id))
    return await service.search_music(db, engine, student.user.id, duo_id, q)


@router.get(
    "/music/browse", response_model=MusicBrowseOut, summary="Browse curated iTunes sections"
)
async def browse_music(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    engine: MusicEngineDep,
    limiter: RateLimiterDep,
) -> MusicBrowseOut:
    await limiter.hit(service.MUSIC_BROWSE_LIMIT, str(student.user.id))
    return await service.browse_music(db, engine, student.user.id, duo_id)


@router.post(
    "/music/queue",
    response_model=QueueItemOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a song to the Duo's queue (DU6); again returns it",
    responses={200: {"description": "Already in the queue"}},
)
async def post_queue(
    duo_id: uuid.UUID,
    body: QueueAdd,
    response: Response,
    student: CurrentStudentDep,
    db: SessionDep,
    engine: MusicEngineDep,
    limiter: RateLimiterDep,
) -> QueueItemOut:
    await limiter.hit(service.QUEUE_LIMIT, str(student.user.id))
    item, added = await service.add_to_queue(
        db,
        engine,
        student.user.id,
        duo_id,
        track_id=body.track_id,
        source=body.source,
        source_track_id=body.id,
    )
    if not added:
        response.status_code = status.HTTP_200_OK
    return item


@router.get(
    "/music/playback",
    response_model=MusicPlaybackOut,
    summary="Resolve the current iTunes preview for playback",
)
async def get_music_playback(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    engine: MusicEngineDep,
    limiter: RateLimiterDep,
) -> MusicPlaybackOut:
    await limiter.hit(service.MEDIA_LIMIT, str(student.user.id))
    return await service.music_playback(db, engine, student.user.id, duo_id)


@router.put(
    "/music/reactions/{track_id}",
    response_model=TrackReactionsOut,
    summary="React to a song, or take it back (DU7); both reacting keeps a moment",
)
async def put_track_reaction(
    duo_id: uuid.UUID,
    track_id: str,
    body: TrackReactionSet,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> TrackReactionsOut:
    await limiter.hit(service.REACT_LIMIT, str(student.user.id))
    return await service.react_to_track(db, student.user.id, duo_id, track_id, body.emoji)


# --- the movie ---------------------------------------------------------------------------------


@router.post(
    "/movie/scene-reactions",
    response_model=SceneReactionsOut,
    summary='"That scene…" for the film being watched (DU11); both reacting keeps a moment',
)
async def post_scene_reaction(
    duo_id: uuid.UUID,
    body: SceneReactionCreate,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> SceneReactionsOut:
    await limiter.hit(service.REACT_LIMIT, str(student.user.id))
    return await service.react_to_scene(db, student.user.id, duo_id, body.movie_id, body.reaction)


# --- shared playback ---------------------------------------------------------------------------


@router.get(
    "/media",
    response_model=MediaStatesOut,
    summary="Where the music and film are now (DU8), for a member joining late",
)
async def get_media(
    duo_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep, limiter: RateLimiterDep
) -> MediaStatesOut:
    await limiter.hit(service.READ_LIMIT, str(student.user.id))
    return await service.media_states(db, student.user.id, duo_id)


@router.post(
    "/media/{media}/commands",
    response_model=MediaStatesOut,
    summary="Play, pause, seek, select, next or clear, for both members (DU8, DU10)",
)
async def post_media_command(
    duo_id: uuid.UUID,
    media: MediaKind,
    body: MediaCommand,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> MediaStatesOut:
    await limiter.hit(service.MEDIA_LIMIT, str(student.user.id))
    return await service.command(db, student.user.id, duo_id, media, body)
