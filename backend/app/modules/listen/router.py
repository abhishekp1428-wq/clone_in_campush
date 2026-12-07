"""HTTP routes for Music (Solo Listening + Listen Together) under ``/v1/listen``."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import RedisDep, SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import RateLimiterDep
from app.modules.listen import provider, service
from app.modules.listen.schemas import (
    CreateListenRoomIn,
    JoinListenRoomIn,
    ListenCommandIn,
    ListenRoomOut,
    ListenSearchResponse,
    TrackStreamOut,
    TransferControlIn,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.verification.deps import CurrentStudentDep

SEARCH_LIMIT = Limit("listen_search", 30, 60)
STREAM_LIMIT = Limit("listen_stream", 30, 60)
COMMAND_LIMIT = Limit("listen_command", 60, 60)

router = APIRouter(
    prefix="/listen",
    tags=["listen"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "/tracks/search",
    response_model=ListenSearchResponse,
    summary="Search real Epidemic Sound preview tracks (local prototype)",
)
async def search_tracks(
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
    q: str = Query(min_length=1, max_length=120),
    limit: int = Query(default=12, ge=1, le=25),
) -> ListenSearchResponse:
    await limiter.hit(SEARCH_LIMIT, str(student.user.id))
    tracks = await provider.search_tracks(
        redis,
        settings,
        query=q,
        partner_user_id=student.user.id,
        limit=limit,
    )
    return ListenSearchResponse(
        tracks=tracks,
        local_prototype_only=True,
        licensing_note=provider.LOCAL_PROTOTYPE_NOTE,
    )


@router.get(
    "/tracks/{track_id}/stream",
    response_model=TrackStreamOut,
    summary="Resolve a real Epidemic Sound preview stream URL for playback",
)
async def get_track_stream(
    track_id: str,
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> TrackStreamOut:
    await limiter.hit(STREAM_LIMIT, str(student.user.id))
    return await provider.get_stream_url(
        redis,
        settings,
        track_id=track_id,
        partner_user_id=student.user.id,
    )


@router.post(
    "/rooms",
    response_model=ListenRoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a synchronized Listen Together room",
)
async def create_room(
    body: CreateListenRoomIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> ListenRoomOut:
    await limiter.hit(COMMAND_LIMIT, str(student.user.id))
    return await service.create_room(db, redis, urls, settings, student.user.id, body)


@router.post(
    "/rooms/join",
    response_model=ListenRoomOut,
    summary="Join an existing Listen Together room by code",
)
async def join_room(
    body: JoinListenRoomIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> ListenRoomOut:
    await limiter.hit(COMMAND_LIMIT, str(student.user.id))
    return await service.join_room_by_code(
        db, redis, urls, settings, student.user.id, body.room_code
    )


@router.get(
    "/rooms/{room_id}",
    response_model=ListenRoomOut,
    summary="Fetch authoritative room state, participants, and playback clock",
)
async def get_room(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> ListenRoomOut:
    return await service.get_room(redis, settings, student.user.id, room_id)


@router.post(
    "/rooms/{room_id}/command",
    response_model=ListenRoomOut,
    summary="Send a server-validated playback command (play, pause, seek, set_track)",
)
async def command_room(
    room_id: uuid.UUID,
    body: ListenCommandIn,
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> ListenRoomOut:
    await limiter.hit(COMMAND_LIMIT, str(student.user.id))
    return await service.command_playback(redis, settings, student.user.id, room_id, body)


@router.post(
    "/rooms/{room_id}/controller",
    response_model=ListenRoomOut,
    summary="Host transfers or reclaims playback control in the room",
)
async def transfer_controller(
    room_id: uuid.UUID,
    body: TransferControlIn,
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> ListenRoomOut:
    return await service.transfer_controller(
        redis, settings, student.user.id, room_id, body.controller_user_id
    )


@router.post(
    "/rooms/{room_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Leave a Listen Together room",
)
async def leave_room(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> None:
    await service.leave_room(redis, settings, student.user.id, room_id)
