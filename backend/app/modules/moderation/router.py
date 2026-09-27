"""Reports (R1). Moderators work them through the operator CLI until the console
(Phase 20)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.core.deps import RedisDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.discovery.service import forget_undo
from app.modules.moderation import reports
from app.modules.moderation.schemas import ReportCreate
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["safety"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.post(
    "/reports",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Report someone, or the other person in a Duo; they leave the reporter's Discover (R1)",
)
async def post_report(
    body: ReportCreate,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
) -> None:
    await limiter.hit(reports.REPORTS_PER_DAY, str(student.user.id))
    other_id = await reports.file_report(db, student.user.id, student.college.id, body, ip_hash)
    await forget_undo(redis, student.user.id, other_id)
