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

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, forbidden
from app.db.enums import MembershipMethod
from app.db.models import College, CollegeDomain, CollegeMembership, CollegeVerification, User


@dataclass(frozen=True)
class CollegeMatch:
    college: College
    domain: CollegeDomain


def college_email_required() -> AppError:
    return forbidden(
        "college_email_required",
        "Use your college email.",
        "Campus Crush is currently limited to students with a verified college email.",
    )


def google_account_not_college() -> AppError:
    return forbidden(
        "google_account_not_college",
        "This isn't a college account.",
        "This Google account isn't managed by your college. Use your college email instead.",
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
        raise college_email_required()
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
        raise google_account_not_college()
    return match


async def require_membership(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Refuses anyone whose college is still unknown, with the same answer the
    member-only endpoints give."""
    found = await membership_of(db, user_id)
    if found is None or not found[1].is_active:
        raise forbidden(
            "college_verification_required",
            "We're still checking which college you're at.",
            "Use your college email, or send a photo of your college ID and we'll confirm it.",
        )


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
