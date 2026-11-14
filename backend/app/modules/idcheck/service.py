"""Submitting a college ID or library card, and the operator's decision.

The photograph exists for exactly as long as the decision takes. It is deleted
the moment an operator approves or rejects, and no student-facing response ever
carries it or its asset id — it holds a name and a roll number and is nobody
else's business.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import uuid7
from app.db.enums import (
    IdCardKind,
    IdCheckStatus,
    MediaPurpose,
    MediaStatus,
    MembershipMethod,
    SwapBonusReason,
)
from app.db.models import College, CollegeDomain, IdCardCheck, MediaAsset, User
from app.infra.storage import ObjectStorage
from app.modules.colleges.service import CollegeMatch, membership_of, record_membership
from app.modules.idcheck.schemas import IdCheckOut
from app.modules.likes import bonuses
from app.modules.media import service as media

# How many times a student may send a card before an operator has to look.
MAX_PENDING = 1


async def latest(db: AsyncSession, user_id: uuid.UUID) -> IdCardCheck | None:
    found: IdCardCheck | None = await db.scalar(
        select(IdCardCheck)
        .where(IdCardCheck.user_id == user_id)
        .order_by(IdCardCheck.created_at.desc())
        .limit(1)
    )
    return found


def view(check: IdCardCheck | None) -> IdCheckOut:
    if check is None:
        return IdCheckOut(status="none")
    return IdCheckOut(
        status=check.status,
        kind=check.kind,
        # Only a refusal is explained; an approval has nothing to say.
        reason=check.reason if check.status is IdCheckStatus.REJECTED else None,
        submitted_at=check.created_at,
        decided_at=check.decided_at,
    )


async def submit(
    db: AsyncSession,
    storage: ObjectStorage,
    settings: Settings,
    user_id: uuid.UUID,
    kind: IdCardKind,
    asset_id: uuid.UUID,
    ip_hash: str | None,
) -> IdCheckOut:
    """Sends a card for review. One at a time: a second while one is waiting
    would just give an operator two of the same thing to look at."""
    current = await latest(db, user_id)
    if current is not None and current.status is IdCheckStatus.PENDING:
        raise conflict("id_check_pending", "We're still checking the one you sent.")
    if current is not None and current.status is IdCheckStatus.APPROVED:
        raise conflict("id_check_done", "You're already verified.")

    asset = await db.scalar(
        select(MediaAsset)
        .where(MediaAsset.id == asset_id, MediaAsset.owner_id == user_id)
        .with_for_update()
    )
    if asset is None or asset.purpose is not MediaPurpose.ID_CARD:
        raise unprocessable("photo_not_found", "That photo no longer exists. Take it again.")
    if asset.status is not MediaStatus.READY:
        raise unprocessable("photo_not_ready", "Wait for the photo to finish processing.")

    check = IdCardCheck(
        id=uuid7(),
        user_id=user_id,
        kind=kind,
        media_asset_id=asset.id,
        status=IdCheckStatus.PENDING,
    )
    db.add(check)
    # Keeps the unused-upload sweep away from it while it waits to be read.
    asset.updated_at = datetime.now(UTC)
    record_audit(
        db,
        "verification.id_card_submitted",
        actor_user_id=user_id,
        target_type="id_check",
        target_id=check.id,
        ip_hash=ip_hash,
        # The kind only. What is on the card never reaches the audit log.
        details={"kind": kind.value},
    )
    await db.commit()

    if settings.id_check_auto_approve:
        # Local and test only: nobody is sitting in the operator console, and a
        # queue nobody works would block every sign-up.
        await decide(db, storage, check.id, approve=True, reason="", admin_id=None)
        return view(await latest(db, user_id))
    return view(check)


async def decide(
    db: AsyncSession,
    storage: ObjectStorage,
    check_id: uuid.UUID,
    *,
    approve: bool,
    reason: str,
    admin_id: uuid.UUID | None,
    college_slug: str | None = None,
) -> IdCardCheck:
    """An operator's answer. The photograph goes with it, either way.

    For a student who joined with an address their college doesn't issue, this
    decision is the only thing standing between them and the app: the card is
    what proves the college, so approving it is what grants the membership.
    `college_slug` says which — required when they have none, ignored when the
    address already proved one.
    """
    check = await db.get(IdCardCheck, check_id, with_for_update=True)
    if check is None:
        raise not_found("id_check_not_found", "That check isn't available.")
    if check.status is not IdCheckStatus.PENDING:
        raise conflict("id_check_decided", "That one has already been answered.")
    if not approve and not reason.strip():
        raise unprocessable("reason_required", "Say what was wrong, so they can fix it.")

    check.status = IdCheckStatus.APPROVED if approve else IdCheckStatus.REJECTED
    check.reason = None if approve else reason.strip()
    check.decided_by_admin_id = admin_id
    check.decided_at = datetime.now(UTC)
    granted: College | None = None
    if approve:
        granted = await _grant_college(db, check.user_id, college_slug)
        # A thank-you for proving who they are, once per student, in the same
        # commit as the decision.
        await bonuses.grant(
            db, check.user_id, SwapBonusReason.ID_VERIFIED, bonuses.ID_VERIFIED_BONUS
        )

    asset_id = check.media_asset_id
    check.media_asset_id = None
    record_audit(
        db,
        "verification.id_card_decided",
        actor_user_id=check.user_id if admin_id is None else None,
        actor_admin_id=admin_id,
        target_type="id_check",
        target_id=check.id,
        details={"approved": approve, "college": granted.slug if granted else None},
    )
    await db.commit()

    # The decision is made and recorded; the image has no reason to exist.
    if asset_id is not None:
        asset = await db.get(MediaAsset, asset_id, with_for_update=True)
        if asset is not None and asset.status is not MediaStatus.DELETED:
            asset.status = MediaStatus.DELETED
            asset.deleted_at = datetime.now(UTC)
            await db.commit()
            await media.purge(db, storage, [asset])
    return check


async def _grant_college(
    db: AsyncSession, user_id: uuid.UUID, college_slug: str | None
) -> College | None:
    """Membership from the card, for a student whose address never proved one.

    Someone who signed up with a college address already has it, and nothing
    here should move them to a different college by accident.
    """
    if await membership_of(db, user_id) is not None:
        return None
    if college_slug is None:
        raise unprocessable(
            "college_required",
            "Say which college this card is from.",
            detail="This student has no college yet, so approving the card is what gives them one.",
        )
    college = await db.scalar(select(College).where(College.slug == college_slug))
    if college is None or not college.is_active:
        raise unprocessable("unknown_college", f"No active college with slug {college_slug!r}.")
    domain = await db.scalar(
        select(CollegeDomain)
        .where(CollegeDomain.college_id == college.id)
        .order_by(CollegeDomain.is_active.desc(), CollegeDomain.created_at)
        .limit(1)
    )
    if domain is None:
        raise unprocessable("college_has_no_domain", f"{college.slug} has no email domain.")
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "That student no longer exists.")
    await record_membership(db, user, CollegeMatch(college, domain), MembershipMethod.ID_CARD)
    return college


async def pending(db: AsyncSession, limit: int = 50) -> list[IdCardCheck]:
    """The operator queue, oldest first: whoever waited longest is seen first."""
    rows = await db.scalars(
        select(IdCardCheck)
        .where(IdCardCheck.status == IdCheckStatus.PENDING)
        .order_by(IdCardCheck.created_at)
        .limit(limit)
    )
    return list(rows.all())
