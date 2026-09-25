"""Authorization for the app's core: a session, a verified college, and a
passed human check (Phase 6). Every profile, Discover and like endpoint
depends on ``CurrentStudentDep``."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep
from app.core.errors import forbidden
from app.db.models import User
from app.modules.colleges.deps import CurrentMember, CurrentMemberDep


async def get_current_student(member: CurrentMemberDep, db: SessionDep) -> CurrentMember:
    user = await db.get(User, member.user.id)
    if user is None or user.human_verified_at is None:
        raise forbidden("human_verification_required", "Finish the quick live check first.")
    return member


CurrentStudentDep = Annotated[CurrentMember, Depends(get_current_student)]
