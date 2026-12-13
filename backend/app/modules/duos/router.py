"""Duos (DU1 to DU3): the private space a match opens.

A Duo's id is its match's id (``matchId`` in ``GET /v1/matches``). Every
endpoint needs a verified student who is one of the Duo's two members.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.core.deps import FieldCipherDep, RedisDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES, problem_doc
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import RateLimiterDep
from app.modules.discovery.router import ViewerDep
from app.modules.duos import board, moments, names, service
from app.modules.duos.schemas import (
    AfterDarkIn,
    AfterDarkOut,
    BoardKind,
    BoardOut,
    DuoBoardIn,
    DuoMemberSettings,
    DuoMemberState,
    DuoNameIn,
    DuoNameOut,
    DuoSeen,
    DuoSnapshot,
    SharedMomentsPage,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/duos",
    tags=["duos"],
    dependencies=[Depends(require_trusted_origin)],
    responses={**PROBLEM_RESPONSES, **problem_doc(410, "The Duo has ended.")},
)


@router.get("/{duo_id}", response_model=DuoSnapshot, summary="The Duo as the student sees it (DU1)")
async def get_duo(
    duo_id: uuid.UUID,
    viewer: ViewerDep,
    db: SessionDep,
    urls: MediaUrlsDep,
    cipher: FieldCipherDep,
) -> DuoSnapshot:
    return await service.snapshot(db, urls, cipher, viewer, duo_id)


@router.get(
    "/{duo_id}/moments",
    response_model=SharedMomentsPage,
    summary="Everything the two of them have done together, newest first (DU4)",
)
async def get_moments(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    before: Annotated[datetime | None, Query()] = None,
    before_id: Annotated[uuid.UUID | None, Query(alias="beforeId")] = None,
    limit: Annotated[int, Query(ge=1, le=moments.PAGE_MAX)] = moments.PAGE_DEFAULT,
) -> SharedMomentsPage:
    return await service.moments_page(
        db, student.user.id, duo_id, before=before, before_id=before_id, limit=limit
    )


@router.post(
    "/{duo_id}/seen",
    response_model=DuoMemberState,
    summary="The student has seen the Duo, or its newest moments, now (DU2)",
)
async def post_seen(
    duo_id: uuid.UUID,
    body: DuoSeen,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> DuoMemberState:
    await limiter.hit(service.SEEN_LIMIT, str(student.user.id))
    return await service.mark_seen(db, student.user.id, duo_id, body)


@router.patch(
    "/{duo_id}/member-settings",
    response_model=DuoMemberState,
    summary="The student's own settings for this Duo: mute (DU3)",
)
async def patch_member_settings(
    duo_id: uuid.UUID,
    body: DuoMemberSettings,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> DuoMemberState:
    await limiter.hit(service.SETTINGS_LIMIT, str(student.user.id))
    return await service.set_muted(db, student.user.id, duo_id, body.muted)


@router.put(
    "/{duo_id}/after-dark",
    response_model=AfterDarkOut,
    summary="The student's own After dark switch; the shelf shows while both are on",
)
async def put_after_dark(
    duo_id: uuid.UUID,
    body: AfterDarkIn,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> AfterDarkOut:
    await limiter.hit(service.AFTER_DARK_LIMIT, str(student.user.id))
    return await service.set_after_dark(db, student.user.id, duo_id, body.on)


@router.put(
    "/{duo_id}/name",
    response_model=DuoNameOut,
    summary="Propose a name for the Duo; it's the Duo's once the other member accepts",
)
async def put_name(
    duo_id: uuid.UUID,
    body: DuoNameIn,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> DuoNameOut:
    await limiter.hit(names.NAME_LIMIT, str(student.user.id))
    return await names.propose(db, student.user.id, duo_id, body.name)


@router.post(
    "/{duo_id}/name/accept",
    response_model=DuoNameOut,
    summary="Accept the name the other member proposed",
)
async def accept_name(
    duo_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep, limiter: RateLimiterDep
) -> DuoNameOut:
    await limiter.hit(names.NAME_LIMIT, str(student.user.id))
    return await names.answer(db, student.user.id, duo_id, accept=True)


@router.post(
    "/{duo_id}/name/decline",
    response_model=DuoNameOut,
    summary="Decline the waiting name (or withdraw your own proposal)",
)
async def decline_name(
    duo_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep, limiter: RateLimiterDep
) -> DuoNameOut:
    await limiter.hit(names.NAME_LIMIT, str(student.user.id))
    return await names.answer(db, student.user.id, duo_id, accept=False)


@router.put(
    "/{duo_id}/board",
    response_model=DuoNameOut,
    summary="The student's own leaderboard switches for this Duo",
)
async def put_board(
    duo_id: uuid.UUID,
    body: DuoBoardIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
) -> DuoNameOut:
    await limiter.hit(names.BOARD_LIMIT, str(student.user.id))
    switches = await names.set_board(db, student.user.id, duo_id, body)
    if body.hidden is not None:
        await board.forget(redis, student.college_id)
    return switches


@router.get(
    "/{duo_id}/board",
    response_model=BoardOut,
    summary="This week's leaderboard on the Duo's campus, and the Duo's own place",
)
async def get_board(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
    kind: Annotated[BoardKind, Query(alias="board")] = "together",
) -> BoardOut:
    await limiter.hit(board.BOARD_LIMIT, str(student.user.id))
    return await board.board(db, redis, student.user.id, duo_id, kind)
