"""Sign-in for a payment gateway's reviewer, who cannot receive an emailed code.

Razorpay will not enable live payments until someone there has opened the app
and seen the checkout. Campus Crush has no passwords: signing in means a code
emailed to a verified college address, and a reviewer has no such address and no
way to read mail sent to one.

So exactly one named account is given a code that is handed over instead of
sent. That is the whole of it. It is not a second door into the app:

* Nothing exists until an operator runs ``reviewer grant`` on the server. With
  no row, every address behaves exactly as it does today.
* A code is accepted for the one address its row names, and for no other.
* The code is stored as ``HMAC-SHA256(AUTH_SECRET, …)``, shown once when it is
  created, and cannot be read back from the database or from this server.
* It stops working on a date chosen when it is granted, and `reviewer revoke`
  ends it immediately — including a code already on screen but not yet typed.
* Every grant, revocation and sign-in is written to the audit log.
* It confers no powers. The account is an ordinary student account: no admin,
  no moderation, nothing another student cannot do.

Everything else about signing in is untouched. The code goes through the same
challenge row as any other, with the same single use, the same expiry, the same
cap on wrong guesses and the same rate limits per address and per network, so a
reviewer code is not a softer target than a student's.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.ids import uuid7
from app.core.security import keyed_hash, new_otp
from app.db.enums import Identity, MembershipMethod
from app.db.models import (
    College,
    CollegeDomain,
    CollegeMembership,
    Profile,
    ReviewerAccess,
    User,
)
from app.modules.auth.users import ensure_active, find_or_create_user, normalize_email
from app.modules.colleges.service import CollegeMatch, record_membership

#: Longest a grant may last. A review takes days, so anything longer is a
#: standing credential nobody is watching.
MAX_DAYS = 30
DEFAULT_DAYS = 14

#: Wrong guesses this grant tolerates in total, across every attempt to use it.
#: A student's code is caught by the per-challenge cap because it dies in ten
#: minutes; a reviewer's stands still for a fortnight, which at the rate limits
#: allows tens of thousands of tries at a six-digit number. This ends it long
#: before that, and an operator can simply grant another.
MAX_FAILED_ATTEMPTS = 20


class ReviewerError(Exception):
    """A grant or revocation that cannot be carried out, explained for the operator."""


@dataclass(frozen=True)
class GrantedAccess:
    access: ReviewerAccess
    user: User
    college: College
    #: Shown once. Not stored anywhere, and unrecoverable afterwards.
    code: str


@dataclass(frozen=True)
class ReviewerListing:
    email: str
    expires_at: datetime
    revoked_at: datetime | None
    granted_by: str
    note: str | None
    last_used_at: datetime | None
    uses: int
    failed_attempts: int

    @property
    def state(self) -> str:
        if self.failed_attempts >= MAX_FAILED_ATTEMPTS:
            return "locked"
        if self.revoked_at is not None:
            return "revoked"
        return "active" if self.expires_at > datetime.now(UTC) else "expired"


def code_hash(secret: str, access_id: uuid.UUID, code: str) -> str:
    """Bound to the row, so a code lifted from one grant is useless in another."""
    return keyed_hash(secret, "reviewer", str(access_id), code)


async def active_reviewer(db: AsyncSession, email: str) -> ReviewerAccess | None:
    """The live grant for this address, if there is one. Nothing else sees it."""
    access = await db.scalar(select(ReviewerAccess).where(ReviewerAccess.email == email))
    return access if access is not None and is_live(access) else None


def is_live(access: ReviewerAccess) -> bool:
    return (
        access.revoked_at is None
        and access.expires_at > datetime.now(UTC)
        and access.failed_attempts < MAX_FAILED_ATTEMPTS
    )


async def record_failure(db: AsyncSession, access_id: uuid.UUID) -> None:
    """A wrong guess against a granted code. Enough of them end the grant."""
    access = await db.get(ReviewerAccess, access_id, with_for_update=True)
    if access is None:
        return
    access.failed_attempts += 1
    if access.failed_attempts >= MAX_FAILED_ATTEMPTS and access.revoked_at is None:
        access.revoked_at = datetime.now(UTC)
        record_audit(
            db,
            "reviewer.locked",
            actor_user_id=None,
            target_type="user",
            target_id=access.user_id,
            details={"email": access.email, "failed_attempts": access.failed_attempts},
        )


async def reviewer_sign_in(
    db: AsyncSession, access_id: uuid.UUID
) -> tuple[ReviewerAccess, User, College] | None:
    """The account behind a reviewer challenge whose code was just accepted.

    Checked again here, rather than trusted from when the code was issued: a
    grant revoked in the minute between the two must not let anyone in.
    """
    row = (
        await db.execute(
            select(ReviewerAccess, User, College)
            .join(User, User.id == ReviewerAccess.user_id)
            .join(CollegeMembership, CollegeMembership.user_id == User.id)
            .join(College, College.id == CollegeMembership.college_id)
            .where(ReviewerAccess.id == access_id)
            .with_for_update(of=ReviewerAccess)
        )
    ).first()
    if row is None:
        return None
    access, user, college = row
    if not is_live(access):
        return None
    ensure_active(user)
    return access, user, college


async def grant(
    db: AsyncSession,
    *,
    email: str,
    college_slug: str,
    operator: str,
    secret: str,
    days: int = DEFAULT_DAYS,
    note: str | None = None,
) -> GrantedAccess:
    """Provisions the reviewer account and its code. The caller commits.

    The account is made ready to use so the reviewer lands in the app rather
    than at the sign-up camera: a real person has to pass the liveness check,
    and a reviewer is not going to. The profile is plainly labelled, carries no
    photographs, and says what it is to anyone who sees it.
    """
    address = normalize_email(email)
    if not 1 <= days <= MAX_DAYS:
        raise ReviewerError(f"--days must be between 1 and {MAX_DAYS}.")

    college = await db.scalar(select(College).where(College.slug == college_slug))
    if college is None:
        raise ReviewerError(f"No college with slug {college_slug!r}. Try `colleges list`.")
    domain = await db.scalar(
        select(CollegeDomain)
        .where(CollegeDomain.college_id == college.id)
        .order_by(CollegeDomain.is_active.desc(), CollegeDomain.created_at)
        .limit(1)
    )
    if domain is None:
        raise ReviewerError(f"{college.slug} has no email domain; add one before granting access.")

    existing = await db.scalar(select(ReviewerAccess).where(ReviewerAccess.email == address))
    await _refuse_if_a_real_account(db, address, already_a_reviewer=existing is not None)

    user, _ = await find_or_create_user(db, address)
    # The live check proves a human is present. This account is vouched for by
    # the operator granting it instead, which is why the grant is logged.
    if user.human_verified_at is None:
        user.human_verified_at = datetime.now(UTC)
    # Nor does it carry a student's card: it is vouched for in the same way.
    if user.id_verified_at is None:
        user.id_verified_at = datetime.now(UTC)
    await record_membership(db, user, CollegeMatch(college, domain), MembershipMethod.EMAIL_OTP)
    await _ensure_profile(db, user, college)

    if existing is not None:
        await db.delete(existing)  # a fresh grant replaces an old one, code and all
        await db.flush()

    access_id = uuid7()
    code = new_otp()
    access = ReviewerAccess(
        id=access_id,
        user_id=user.id,
        email=address,
        code_hash=code_hash(secret, access_id, code),
        expires_at=datetime.now(UTC) + timedelta(days=days),
        granted_by=operator,
        note=note,
    )
    db.add(access)
    record_audit(
        db,
        "reviewer.granted",
        actor_user_id=None,
        target_type="user",
        target_id=user.id,
        details={"email": address, "days": days, "by": operator, "note": note},
    )
    await db.flush()
    return GrantedAccess(access=access, user=user, college=college, code=code)


async def revoke(db: AsyncSession, email: str) -> bool:
    """Ends access now. A code already issued but not yet typed stops working too."""
    address = normalize_email(email)
    access = await db.scalar(select(ReviewerAccess).where(ReviewerAccess.email == address))
    if access is None or access.revoked_at is not None:
        return False
    access.revoked_at = datetime.now(UTC)
    record_audit(
        db,
        "reviewer.revoked",
        actor_user_id=None,
        target_type="user",
        target_id=access.user_id,
        details={"email": address},
    )
    return True


async def listing(db: AsyncSession) -> list[ReviewerListing]:
    rows = (
        await db.execute(select(ReviewerAccess).order_by(ReviewerAccess.created_at.desc()))
    ).scalars()
    return [
        ReviewerListing(
            email=row.email,
            expires_at=row.expires_at,
            revoked_at=row.revoked_at,
            granted_by=row.granted_by,
            note=row.note,
            last_used_at=row.last_used_at,
            uses=row.uses,
            failed_attempts=row.failed_attempts,
        )
        for row in rows
    ]


async def _refuse_if_a_real_account(
    db: AsyncSession, address: str, *, already_a_reviewer: bool
) -> None:
    """A student's address must never become a shared credential.

    Granting rewrites college membership, marks the account as having passed the
    live human check, and hands a standing code to someone outside the company.
    Doing that to a real student's account would be a quiet takeover of it, so a
    typo in ``--email`` stops here rather than being discovered later.
    """
    if already_a_reviewer:
        return  # re-granting to the same reviewer replaces their code; that's the point
    user = await db.scalar(select(User).where(User.email == address))
    if user is None:
        return
    profile = await db.scalar(
        select(Profile.onboarding_completed_at).where(Profile.user_id == user.id)
    )
    if profile is not None:
        raise ReviewerError(
            f"{address} is a student account that has finished signing up. Reviewer access "
            "would take it over. Use an address that belongs to no one."
        )


async def _ensure_profile(db: AsyncSession, user: User, college: College) -> None:
    """A finished profile, so the app opens on its own screens rather than on
    onboarding. Deliberately dull, and honest about whose account it is."""
    profile = await db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is not None:
        if profile.onboarding_completed_at is None:
            profile.onboarding_completed_at = datetime.now(UTC)
        return
    db.add(
        Profile(
            user_id=user.id,
            college_id=college.id,
            username=await _free_username(db, college.id),
            name="Payments Reviewer",
            birth_date=datetime(2000, 1, 1).date(),
            identity=Identity.PRIVATE,
            program="Account review",
            year="n/a",
            semester="n/a",
            graduation_year="n/a",
            city=college.city,
            bio="A review account for the payment provider. Not a student.",
            completeness=100,
            onboarding_completed_at=datetime.now(UTC),
        )
    )


async def _free_username(db: AsyncSession, college_id: uuid.UUID) -> str:
    """Handles are unique per campus, so only this campus's are in the way."""
    for attempt in range(1, 50):
        candidate = "reviewer" if attempt == 1 else f"reviewer{attempt}"
        taken = await db.scalar(
            select(Profile.user_id).where(
                Profile.username == candidate, Profile.college_id == college_id
            )
        )
        if taken is None:
            return candidate
    raise ReviewerError("Could not find a free username for the reviewer profile.")
