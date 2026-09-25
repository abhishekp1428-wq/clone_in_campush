"""/v1/colleges (public) and /v1/me/college (the signed-in student's membership)."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.deps import SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.modules.colleges.deps import CurrentMemberDep
from app.modules.colleges.schemas import (
    CollegeSummary,
    MembershipResponse,
    SupportedCollege,
    SupportedCollegesResponse,
)
from app.modules.colleges.service import active_colleges

router = APIRouter(tags=["colleges"], responses=PROBLEM_RESPONSES)


@router.get(
    "/colleges",
    response_model=SupportedCollegesResponse,
    summary="Campuses students can join, with their email domains",
)
async def list_colleges(db: SessionDep) -> SupportedCollegesResponse:
    return SupportedCollegesResponse(
        colleges=[
            SupportedCollege(
                **CollegeSummary.of(college).model_dump(),
                email_domains=[domain.domain for domain in domains],
                google_sign_in=any(domain.allow_google_sign_in for domain in domains),
            )
            for college, domains in await active_colleges(db)
        ]
    )


@router.get(
    "/me/college",
    response_model=MembershipResponse,
    summary="The signed-in student's verified college",
)
async def my_college(member: CurrentMemberDep) -> MembershipResponse:
    return MembershipResponse(
        college=CollegeSummary.of(member.college),
        verified_email=member.membership.verified_email,
        method=member.membership.method,
        verified_at=member.membership.verified_at,
    )
