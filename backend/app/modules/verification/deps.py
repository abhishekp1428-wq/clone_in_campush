"""Authorization for the app's core: a session, a verified college, a passed
human check (Phase 6) and an approved college ID or library card.

Every profile, Discover, like, Duo and Campus endpoint depends on
``CurrentStudentDep``. The card check itself depends on
``LiveCheckedMemberDep``: the live check must come first, the card second.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep
from app.core.errors import forbidden
from app.db.models import User
from app.modules.colleges.deps import CurrentMember, CurrentMemberDep


async def get_live_checked_member(member: CurrentMemberDep, db: SessionDep) -> CurrentMember:
    # `human_verified_at` is written only by an authoritative provider result
    # (Phase 6). Waving this guard through for a well-known id, or when the read
    # fails, is exactly the "photo uploaded = human verified" shortcut the
    # design forbids. Local development passes the real check through the
    # `local_dev` provider, which writes the same column.
    user = await db.get(User, member.user.id)
    if user is None or user.human_verified_at is None:
        raise forbidden("human_verification_required", "Finish the quick live check first.")
    return member


LiveCheckedMemberDep = Annotated[CurrentMember, Depends(get_live_checked_member)]


async def get_current_student(member: LiveCheckedMemberDep, db: SessionDep) -> CurrentMember:
    # `id_verified_at` is written only when the server approves a card
    # (`app.modules.idcheck`). Until then the student can do nothing but finish
    # the card check, on any device and through any client.
    user = await db.get(User, member.user.id)
    if user is None or user.id_verified_at is None:
        raise forbidden("id_verification_required", "Check your college ID or library card first.")
    return member


CurrentStudentDep = Annotated[CurrentMember, Depends(get_current_student)]


def fully_verified(user: User) -> bool:
    """Both checks done: the rule every list of students applies to who appears."""
    return user.human_verified_at is not None and user.id_verified_at is not None
