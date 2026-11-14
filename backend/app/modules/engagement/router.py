"""Invites and the daily check-in (``/v1/me/invite``, ``/v1/me/check-in``)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import RateLimiterDep
from app.modules.engagement import checkin, invites
from app.modules.engagement.schemas import CheckInOut, InviteOut, RedeemIn, RedeemOut
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["engagement"],
    responses=PROBLEM_RESPONSES,
    dependencies=[Depends(require_trusted_origin)],
)


@router.get("/me/invite", response_model=InviteOut, summary="The student's invite code and rewards")
async def get_invite(student: CurrentStudentDep, db: SessionDep) -> InviteOut:
    return await invites.summary(db, student.user.id)


@router.post(
    "/me/invite/redeem",
    response_model=RedeemOut,
    summary="Join with a friend's code: swaps for both (new accounts only)",
)
async def redeem_invite(
    body: RedeemIn,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
    settings: SettingsDep,
) -> RedeemOut:
    return await invites.redeem(
        db, limiter, student.user.id, body.code, secret=settings.auth_secret.get_secret_value()
    )


@router.post(
    "/me/check-in",
    response_model=CheckInOut,
    summary="The app was opened today: keeps the streak and when the student was last active",
)
async def post_check_in(
    student: CurrentStudentDep, db: SessionDep, limiter: RateLimiterDep
) -> CheckInOut:
    await limiter.hit(checkin.CHECK_IN_LIMIT, str(student.user.id))
    return await checkin.check_in(db, student.user.id)
