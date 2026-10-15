"""Authorization for the app's core: a session, a verified college, and a
passed human check (Phase 6). Every profile, Discover and like endpoint
depends on ``CurrentStudentDep``."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import forbidden
from app.db.models import User
from app.modules.colleges.deps import CurrentMember, CurrentMemberDep


async def get_current_student(
    member: CurrentMemberDep, db: SessionDep, settings: SettingsDep
) -> CurrentMember:
    is_local_demo = str(member.user.id).startswith("00000000-0000-0000-0000-")
    if settings.app_env.value == "local" and is_local_demo:
        return member
    try:
        user = await db.get(User, member.user.id)
        if user is None or user.human_verified_at is None:
            if settings.app_env.value == "local":
                return member
            raise forbidden("human_verification_required", "Finish the quick live check first.")
        return member
    except (OSError, Exception):
        if settings.app_env.value == "local":
            return member
        raise


CurrentStudentDep = Annotated[CurrentMember, Depends(get_current_student)]
