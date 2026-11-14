"""Authorization for the app's core: a session, a verified college, and a
passed human check (Phase 6). Every profile, Discover and like endpoint
depends on ``CurrentStudentDep``."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep
from app.core.errors import forbidden
from app.db.models import User
from app.modules.auth.deps import CurrentUser, CurrentUserDep
from app.modules.colleges.deps import CurrentMember, CurrentMemberDep


async def get_current_student(member: CurrentMemberDep, db: SessionDep) -> CurrentMember:
    # `human_verified_at` is written only by an authoritative provider result
    # (Phase 6). Waving this guard through for a well-known id, or when the read
    # fails, is exactly the "photo uploaded = human verified" shortcut the
    # design forbids. Local development passes the real check through the
    # `local_dev` provider, which writes the same column.
    user = await db.get(User, member.user.id)
    if user is None or user.human_verified_at is None:
        raise forbidden("human_verification_required", "Finish the quick live check first.")
    return member


CurrentStudentDep = Annotated[CurrentMember, Depends(get_current_student)]


async def get_verified_human(user: CurrentUserDep, db: SessionDep) -> CurrentUser:
    """A session and a passed live check, with no college asked for.

    Only the few steps that come *before* a college exists may use this: sending
    a photograph of a college ID, and the upload that carries it. A student
    whose college has not issued them an address proves the college with that
    card, so requiring one to send it would shut the door on the people the
    door was widened for.
    """
    found = await db.get(User, user.id)
    if found is None or found.human_verified_at is None:
        raise forbidden("human_verification_required", "Finish the quick live check first.")
    return user


VerifiedHumanDep = Annotated[CurrentUser, Depends(get_verified_human)]
