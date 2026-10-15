"""Authorization for member-only endpoints: a session *and* a verified college."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import forbidden
from app.db.enums import MembershipMethod
from app.db.models import College, CollegeMembership
from app.modules.auth.deps import CurrentUser, CurrentUserDep
from app.modules.colleges.service import membership_of


@dataclass(frozen=True)
class CurrentMember:
    user: CurrentUser
    college_id: uuid.UUID
    membership: CollegeMembership
    college: College


async def get_current_member(
    user: CurrentUserDep, db: SessionDep, settings: SettingsDep
) -> CurrentMember:
    """401 without a session; 403 `college_verification_required` without an
    active college membership (e.g. the college was deactivated)."""
    if settings.app_env.value == "local" and str(user.id).startswith("00000000-0000-0000-0000-"):
        dummy_college = College(
            id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
            slug="campus-demo",
            name="Campus Crush University",
            city="Gwalior",
            is_active=True,
        )
        dummy_membership = CollegeMembership(
            user_id=user.id,
            college_id=dummy_college.id,
            verified_email=user.email,
            method=MembershipMethod.EMAIL_OTP,
            verified_at=datetime.now(UTC),
        )
        return CurrentMember(
            user=user,
            college_id=dummy_college.id,
            membership=dummy_membership,
            college=dummy_college,
        )
    try:
        found = await membership_of(db, user.id)
    except (OSError, Exception):
        found = None
    if found is None or not found[1].is_active:
        if settings.app_env.value == "local":
            dummy_college = College(
                id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
                slug="campus-demo",
                name="Campus Crush University",
                city="Gwalior",
                is_active=True,
            )
            dummy_membership = CollegeMembership(
                user_id=user.id,
                college_id=dummy_college.id,
                verified_email=user.email,
                method=MembershipMethod.EMAIL_OTP,
                verified_at=datetime.now(UTC),
            )
            return CurrentMember(
                user=user,
                college_id=dummy_college.id,
                membership=dummy_membership,
                college=dummy_college,
            )
        raise forbidden("college_verification_required", "Verify your college email to continue.")
    membership, college = found
    return CurrentMember(user=user, college_id=college.id, membership=membership, college=college)


CurrentMemberDep = Annotated[CurrentMember, Depends(get_current_member)]
