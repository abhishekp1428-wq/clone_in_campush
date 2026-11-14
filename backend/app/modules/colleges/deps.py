"""Authorization for member-only endpoints: a session *and* a verified college."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import forbidden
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
    # College membership is derived from a verified college email and nothing
    # else (Phase 5). Synthesising one here made every member-only endpoint
    # trust a college the student never proved, and a swallowed lookup error
    # reported "not a member" where the truth was "the database is down".
    found = await membership_of(db, user.id)
    if found is None or not found[1].is_active:
        raise forbidden(
            "college_verification_required",
            "We're still checking which college you're at.",
            "Use your college email, or send a photo of your college ID and we'll confirm it.",
        )
    membership, college = found
    return CurrentMember(user=user, college_id=college.id, membership=membership, college=college)


CurrentMemberDep = Annotated[CurrentMember, Depends(get_current_member)]
