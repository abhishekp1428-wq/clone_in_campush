"""/v1/me: the signed-in account. Later phases add college, verification and
onboarding state to this response."""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter
from sqlalchemy import select

from app.core.deps import SessionDep
from app.core.errors import PROBLEM_RESPONSES, unauthorized
from app.core.schemas import ApiModel
from app.db.models import Profile, User
from app.modules.auth.deps import CurrentUserDep
from app.modules.colleges.schemas import CollegeSummary
from app.modules.colleges.service import membership_of

router = APIRouter(tags=["me"], responses=PROBLEM_RESPONSES)


class MeResponse(ApiModel):
    id: uuid.UUID
    email: str
    created_at: datetime
    college: CollegeSummary | None
    human_verified: bool
    profile_complete: bool


@router.get("/me", response_model=MeResponse, summary="The signed-in account")
async def me(current: CurrentUserDep, db: SessionDep) -> MeResponse:
    user = await db.get(User, current.id)
    if user is None:
        raise unauthorized()
    membership = await membership_of(db, user.id)
    profile_completed = await db.scalar(
        select(Profile.onboarding_completed_at).where(Profile.user_id == user.id)
    )
    return MeResponse(
        id=user.id,
        email=user.email,
        created_at=user.created_at,
        college=CollegeSummary.of(membership[1]) if membership else None,
        human_verified=user.human_verified_at is not None,
        profile_complete=profile_completed is not None,
    )
