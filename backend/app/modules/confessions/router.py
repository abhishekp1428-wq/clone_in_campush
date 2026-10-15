"""HTTP routes for the campus confessions wall (Phase 17, CF1 to CF4).

Every endpoint requires an authenticated, college-verified student.
Authorship is never revealed to students.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.confessions import service
from app.modules.confessions.schemas import (
    ConfessionCreateIn,
    ConfessionOut,
    ConfessionReportIn,
    ConfessionSort,
    LoveResponse,
)
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/confessions",
    tags=["confessions"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "",
    response_model=list[ConfessionOut],
    summary="List confessions on the campus wall (CF1)",
)
async def list_confessions(
    student: CurrentStudentDep,
    db: SessionDep,
    sort: ConfessionSort = Query(default="latest"),
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ConfessionOut]:
    """Returns confessions for the viewer's college, newest or most-loved first, or 'mine'."""
    return await service.list_confessions(
        db=db,
        user_id=student.user.id,
        college_id=student.college.id,
        sort=sort,
        limit=limit,
    )


@router.post(
    "",
    response_model=ConfessionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Post a confession anonymously to the campus wall (CF2)",
)
async def create_confession(
    body: ConfessionCreateIn,
    student: CurrentStudentDep,
    db: SessionDep,
) -> ConfessionOut:
    """Creates a confession after validating that it contains no identifying info."""
    return await service.create_confession(
        db=db,
        user_id=student.user.id,
        college_id=student.college.id,
        body=body,
    )


@router.post(
    "/{confession_id}/love",
    response_model=LoveResponse,
    summary="Love or un-love a confession (CF3)",
)
async def toggle_love(
    confession_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
) -> LoveResponse:
    """Toggles love idempotently for the calling student."""
    return await service.toggle_love(
        db=db,
        user_id=student.user.id,
        confession_id=confession_id,
    )


@router.delete(
    "/{confession_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete one of the student's own confessions (CF4)",
)
async def delete_confession(
    confession_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
) -> None:
    """Author deletion of a confession."""
    await service.delete_confession(
        db=db,
        user_id=student.user.id,
        confession_id=confession_id,
    )


@router.post(
    "/{confession_id}/report",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Report a confession to moderation",
)
async def report_confession(
    confession_id: uuid.UUID,
    body: ConfessionReportIn,
    student: CurrentStudentDep,
    db: SessionDep,
) -> None:
    """Files a report on a confession. Post auto-hides if 3 distinct students report it."""
    await service.report_confession(
        db=db,
        reporter_id=student.user.id,
        confession_id=confession_id,
        body=body,
    )
