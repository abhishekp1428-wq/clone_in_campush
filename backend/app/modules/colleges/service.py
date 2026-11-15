"""College membership, decided only by the server.

A student belongs to a college when they have *proven* control of an address on
one of its active email domains: by a one-time code sent to it, or by a Google
ID token whose hosted domain (``hd``) is that domain and for which the college
allows Google sign-in. The browser never tells us which college someone is in.

Domains match exactly (``student@cs.example.edu`` is not ``example.edu``); a
college that uses several domains lists each one.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, forbidden
from app.db.enums import MembershipMethod
from app.db.models import (
    College,
    CollegeDomain,
    CollegeMembership,
    CollegeVerification,
    Profile,
    User,
)


@dataclass(frozen=True)
class CollegeMatch:
    college: College
    domain: CollegeDomain


async def campus_email_required(db: AsyncSession) -> AppError:
    """403: the address isn't one a campus we're open to issues.

    The message names the campus and the exact domain, because "use your
    college email" is no help to someone who doesn't know whether theirs
    counts — and the list is data, so opening a second campus changes what
    students are told without anybody editing a sentence.
    """
    campuses = await active_colleges(db)
    domains = sorted(
        {domain.domain for _, domains in campuses for domain in domains if domain.is_active}
    )
    if not domains:
        return forbidden(
            "college_email_required",
            "Campus Crush isn't open to any campus right now.",
            "Try again soon.",
        )
    names = ", ".join(college.name for college, _ in campuses)
    listed = " or ".join(f"@{domain}" for domain in domains)
    return forbidden(
        "college_email_required",
        f"Use your {listed} address.",
        f"Campus Crush is open to {names} right now.",
    )


async def google_account_not_campus(db: AsyncSession) -> AppError:
    campuses = await active_colleges(db)
    names = ", ".join(college.name for college, _ in campuses) or "the campus"
    return forbidden(
        "google_account_not_college",
        "This isn't your campus account.",
        f"This Google account isn't managed by {names}. Use the email code instead.",
    )


def email_domain(email: str) -> str:
    return email.rsplit("@", 1)[1].lower()


async def match_college(db: AsyncSession, email: str) -> CollegeMatch | None:
    """The active college whose active domain is exactly this address's domain."""
    row = (
        await db.execute(
            select(CollegeDomain, College)
            .join(College, College.id == CollegeDomain.college_id)
            .where(
                CollegeDomain.domain == email_domain(email),
                CollegeDomain.is_active.is_(True),
                College.is_active.is_(True),
            )
        )
    ).one_or_none()
    if row is None:
        return None
    domain, college = row
    return CollegeMatch(college=college, domain=domain)


async def require_college(db: AsyncSession, email: str) -> CollegeMatch:
    match = await match_college(db, email)
    if match is None:
        raise await campus_email_required(db)
    return match


async def require_google_college(
    db: AsyncSession, email: str, hosted_domain: str | None
) -> CollegeMatch:
    """A Google account proves membership only when the college manages it
    (Google Workspace ``hd`` equal to the domain) and allows Google sign-in.
    A personal Google account created with a college address has no ``hd``."""
    match = await require_college(db, email)
    if not match.domain.allow_google_sign_in or (hosted_domain or "").lower() != (
        match.domain.domain
    ):
        raise await google_account_not_campus(db)
    return match


async def record_membership(
    db: AsyncSession,
    user: User,
    match: CollegeMatch,
    method: MembershipMethod,
    *,
    otp_challenge_id: uuid.UUID | None = None,
    ip_hash: str | None = None,
) -> None:
    """Sets the user's college from a verification that just succeeded and
    appends the verification record (caller commits)."""
    now = datetime.now(UTC)
    await db.execute(
        insert(CollegeMembership)
        .values(
            user_id=user.id,
            college_id=match.college.id,
            verified_email=user.email,
            method=method,
            verified_at=now,
        )
        .on_conflict_do_update(
            index_elements=[CollegeMembership.user_id],
            set_={
                "college_id": match.college.id,
                "verified_email": user.email,
                "method": method,
                "verified_at": now,
                "updated_at": now,
            },
        )
    )
    # The profile carries the campus too, because a handle is unique within one
    # and a unique index cannot span two tables. Moving a membership without
    # moving the profile would leave a student holding a handle on a campus
    # they have left, so the two move together or not at all.
    await db.execute(
        update(Profile)
        .where(Profile.user_id == user.id, Profile.college_id != match.college.id)
        .values(college_id=match.college.id)
    )
    db.add(
        CollegeVerification(
            user_id=user.id,
            college_id=match.college.id,
            college_domain_id=match.domain.id,
            email=user.email,
            method=method,
            otp_challenge_id=otp_challenge_id,
            verified_at=now,
        )
    )
    record_audit(
        db,
        "college.verified",
        actor_user_id=user.id,
        target_type="college",
        target_id=match.college.id,
        ip_hash=ip_hash,
        details={"method": method.value},
    )


async def membership_of(
    db: AsyncSession, user_id: uuid.UUID
) -> tuple[CollegeMembership, College] | None:
    row = (
        await db.execute(
            select(CollegeMembership, College)
            .join(College, College.id == CollegeMembership.college_id)
            .where(CollegeMembership.user_id == user_id)
        )
    ).one_or_none()
    if row is None:
        return None
    membership, college = row
    return membership, college


async def active_colleges(db: AsyncSession) -> list[tuple[College, list[CollegeDomain]]]:
    colleges = (
        await db.scalars(select(College).where(College.is_active.is_(True)).order_by(College.name))
    ).all()
    domains = (
        await db.scalars(
            select(CollegeDomain)
            .where(
                CollegeDomain.is_active.is_(True),
                CollegeDomain.college_id.in_([college.id for college in colleges]),
            )
            .order_by(CollegeDomain.domain)
        )
    ).all()
    return [
        (college, [domain for domain in domains if domain.college_id == college.id])
        for college in colleges
    ]
