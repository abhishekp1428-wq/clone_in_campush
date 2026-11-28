"""Duo activities (AC1 to AC5), plus a movie pick's rounds and choice.

Every endpoint needs a verified student who is one of the Duo's two members,
while it's open (404 otherwise; 410 once it ended). Runs are always returned as
the student sees them: the other member's answers only once revealed.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import FieldCipherDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES, problem_doc
from app.core.origin import require_trusted_origin
from app.db.enums import ActivityKind
from app.modules.activities import service
from app.modules.activities.schemas import (
    AnswerIn,
    ChooseMovie,
    NextRound,
    RunOut,
    RunsPage,
    RunStart,
)
from app.modules.auth.deps import RateLimiterDep
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/duos/{duo_id}/activity-runs",
    tags=["activities"],
    dependencies=[Depends(require_trusted_origin)],
    responses={**PROBLEM_RESPONSES, **problem_doc(410, "The Duo has ended.")},
)

NOT_READY = problem_doc(425, "Not ready: both members need to answer first (`not_ready`).")


@router.get(
    "", response_model=RunsPage, summary="The Duo's runs, most recently changed first (AC5)"
)
async def get_runs(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    kind: ActivityKind | None = None,
    state: Annotated[Literal["open", "completed"] | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=service.PAGE_MAX)] = service.PAGE_DEFAULT,
) -> RunsPage:
    return await service.list_runs(
        db,
        cipher,
        student.user.id,
        duo_id,
        kind=kind,
        open_only=None if state is None else state == "open",
        limit=limit,
    )


@router.post(
    "",
    response_model=RunOut,
    status_code=status.HTTP_201_CREATED,
    summary="Start an activity, or resume the Duo's open run of it (AC1)",
    responses={200: {"description": "The Duo's open run of this kind, resumed"}},
)
async def post_run(
    duo_id: uuid.UUID,
    body: RunStart,
    response: Response,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.START_LIMIT, str(student.user.id))

    async def count_new(match_id: uuid.UUID) -> None:
        await limiter.hit(service.DUO_DAILY_START_LIMIT, str(match_id))

    run, created = await service.start(
        db, cipher, student.user.id, duo_id, body.kind, before_new=count_new
    )
    if not created:
        response.status_code = status.HTTP_200_OK
    return run


@router.get("/{run_id}", response_model=RunOut, summary="One run, as the student sees it (AC5)")
async def get_run(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
) -> RunOut:
    return await service.get_run(db, cipher, student.user.id, duo_id, run_id)


@router.post(
    "/{run_id}/answers",
    response_model=RunOut,
    status_code=status.HTTP_201_CREATED,
    summary="Seal an answer (AC2); the same clientCommandId again returns the run",
    responses={
        200: {"description": "A retry: the answer was already sealed"},
        **NOT_READY,
    },
)
async def post_answer(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    body: AnswerIn,
    response: Response,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    run, created = await service.answer(db, cipher, student.user.id, duo_id, run_id, body)
    if not created:
        response.status_code = status.HTTP_200_OK
    return run


@router.post(
    "/{run_id}/reveal",
    response_model=RunOut,
    summary="Reveal both answers once both are sealed (AC3); again returns the same",
    responses=NOT_READY,
)
async def post_reveal(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    return await service.reveal(db, cipher, student.user.id, duo_id, run_id)


@router.post(
    "/{run_id}/save-plan",
    response_model=RunOut,
    summary="Pin a revealed first-hangout plan to the Duo (AC4)",
    responses=NOT_READY,
)
async def post_save_plan(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    return await service.save_plan(db, cipher, student.user.id, duo_id, run_id)


@router.post(
    "/{run_id}/rounds",
    response_model=RunOut,
    summary='Another round of "What should we watch?" (the same one if both ask)',
    responses=NOT_READY,
)
async def post_round(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    body: NextRound,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    return await service.next_round(db, cipher, student.user.id, duo_id, run_id, body.after)


@router.post(
    "/{run_id}/choose",
    response_model=RunOut,
    summary="Settle on a film one of you picked; completes the movie pick",
)
async def post_choose(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    body: ChooseMovie,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    return await service.choose_movie(db, cipher, student.user.id, duo_id, run_id, body.movie_id)


@router.post(
    "/{run_id}/end",
    response_model=RunOut,
    summary="End an unfinished game; it frees the slot and counts as not played",
)
async def post_end(
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> RunOut:
    await limiter.hit(service.ANSWER_LIMIT, str(student.user.id))
    return await service.end(db, cipher, student.user.id, duo_id, run_id)
