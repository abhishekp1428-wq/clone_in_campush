"""HTTP routes for Campus Games (`/v1/games`)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status

from app.core.deps import RedisDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import RateLimiterDep
from app.modules.campus_games import service
from app.modules.campus_games.schemas import (
    CampusGameInviteOut,
    CreateRoomIn,
    GameActionIn,
    GameRoomOut,
    GamesLobbyOut,
    JoinRoomIn,
    PlayerGameProfileOut,
    QuickInviteIn,
    SendInviteIn,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/games",
    tags=["campus-games"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "/lobby",
    response_model=GamesLobbyOut,
    summary="Campus Games lobby, stats, friends & leaderboard",
)
async def get_lobby(
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GamesLobbyOut:
    return await service.get_lobby(db, redis, urls, student.user.id, student.college.id)


@router.post(
    "/rooms",
    response_model=GameRoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new multiplayer game room",
)
async def create_room(
    body: CreateRoomIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
) -> GameRoomOut:
    return await service.create_room(
        db, redis, urls, limiter, student.user.id, student.college.id, body
    )


@router.post("/rooms/join", response_model=GameRoomOut, summary="Join a game room by room code")
async def join_by_code(
    body: JoinRoomIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameRoomOut:
    return await service.join_room_by_code(
        db, redis, urls, student.user.id, student.college.id, body.room_code
    )


@router.post(
    "/rooms/{room_id}/join", response_model=GameRoomOut, summary="Join an open game room by ID"
)
async def join_by_id(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameRoomOut:
    return await service.join_room_by_id(
        db, redis, urls, student.user.id, student.college.id, room_id
    )


@router.get(
    "/rooms/{room_id}", response_model=GameRoomOut, summary="Get authoritative game room state"
)
async def get_room(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameRoomOut:
    return await service.get_room(db, redis, urls, student.user.id, room_id)


@router.post(
    "/rooms/{room_id}/start", response_model=GameRoomOut, summary="Start a waiting game room"
)
async def start_room(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameRoomOut:
    return await service.start_room(db, redis, urls, student.user.id, room_id)


@router.post(
    "/rooms/{room_id}/action",
    response_model=GameRoomOut,
    summary="Submit a server-validated game action",
)
async def post_action(
    room_id: uuid.UUID,
    body: GameActionIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
) -> GameRoomOut:
    return await service.perform_action(
        db, redis, urls, limiter, student.user.id, room_id, body.action, body.payload
    )


@router.post(
    "/rooms/{room_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Leave a waiting room or forfeit an active match",
)
async def leave_room(
    room_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
) -> None:
    await service.leave_room(db, redis, student.user.id, room_id)


@router.post(
    "/invites",
    response_model=CampusGameInviteOut,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a student to an existing waiting room",
)
async def send_invite(
    body: SendInviteIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
) -> CampusGameInviteOut:
    return await service.send_invite(
        db, redis, urls, limiter, student.user.id, body.room_id, body.to_public_id
    )


@router.post(
    "/invites/quick",
    response_model=GameRoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a room and invite a friend in one step",
)
async def quick_invite(
    body: QuickInviteIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
) -> GameRoomOut:
    return await service.quick_invite(
        db,
        redis,
        urls,
        limiter,
        student.user.id,
        student.college.id,
        body.game_type,
        body.to_public_id,
    )


@router.post(
    "/invites/{invite_id}/accept", response_model=GameRoomOut, summary="Accept a game invite"
)
async def accept_invite(
    invite_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameRoomOut:
    return await service.accept_invite(
        db, redis, urls, student.user.id, student.college.id, invite_id
    )


@router.post(
    "/invites/{invite_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Decline a game invite",
)
async def decline_invite(
    invite_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
) -> None:
    await service.decline_invite(db, redis, student.user.id, invite_id)


@router.get(
    "/players/{public_id}",
    response_model=PlayerGameProfileOut,
    summary="View a campus player's game stats and achievements",
)
async def player_profile(
    public_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    urls: MediaUrlsDep,
) -> PlayerGameProfileOut:
    return await service.get_player_profile(
        db, urls, student.user.id, student.college.id, public_id
    )
