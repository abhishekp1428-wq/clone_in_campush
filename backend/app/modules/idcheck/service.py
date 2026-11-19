"""Submitting a college ID or library card, and the operator's decision.

The address proved the campus; this proves the student. An operator reads the
name on the card against the account it came from, which is what stops one
student signing up as another on an address they happen to be able to read.

The photograph exists for exactly as long as the decision takes. It is deleted
the moment an operator approves or rejects, and no student-facing response ever
carries it or its asset id — it holds a name and a roll number and is nobody
else's business.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import uuid7
from app.db.enums import IdCardKind, IdCheckStatus, MediaPurpose, MediaStatus, SwapBonusReason
from app.db.models import IdCardCheck, MediaAsset
from app.infra.storage import ObjectStorage
from app.modules.idcheck.schemas import IdCheckOut
from app.modules.likes import bonuses
from app.modules.media import service as media
from app.modules.notifications import service as notifications

# How many times a student may send a card before an operator has to look.
MAX_PENDING = 1
# A card nobody has looked at in this long is let go: the photograph holds a
# name and a roll number, and "for as long as the decision takes" can't mean
# for ever. The student is told, and can send it again.
PENDING_FOR_AT_MOST = timedelta(days=30)
EXPIRED_REASON = "Nobody could check your card in time. Please send it again."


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
) -> IdCardCheck:
    """An operator's answer. The photograph goes with it, either way."""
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
    if approve and await bonuses.grant(
        db, check.user_id, SwapBonusReason.ID_VERIFIED, bonuses.ID_VERIFIED_BONUS
    ):
        # A thank-you for proving who they are, once per student, in the same
        # commit as the decision, and said, as invites and streaks say theirs.
        await notifications.bonus(
            db,
            check.user_id,
            bonuses.ID_VERIFIED_BONUS,
            "Your college ID was checked.",
            ref="id-verified",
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
        details={"approved": approve},
    )
    await db.commit()

    # The decision is made and recorded; the image has no reason to exist.
    await _drop_photo(db, storage, asset_id)
    return check


async def _drop_photo(db: AsyncSession, storage: ObjectStorage, asset_id: uuid.UUID | None) -> None:
    if asset_id is None:
        return
    asset = await db.get(MediaAsset, asset_id, with_for_update=True)
    if asset is not None and asset.status is not MediaStatus.DELETED:
        asset.status = MediaStatus.DELETED
        asset.deleted_at = datetime.now(UTC)
        await db.commit()
        await media.purge(db, storage, [asset])


async def expire_stale(db: AsyncSession, storage: ObjectStorage) -> int:
    """Lets go of cards no operator decided within ``PENDING_FOR_AT_MOST``.

    Recorded as refused with a reason that says what happened and what to do,
    which is what the student's ID screen shows; the photograph is deleted, as
    after any decision. Nobody decided, so nobody is named as deciding.
    """
    stale = list(
        (
            await db.scalars(
                select(IdCardCheck)
                .where(
                    IdCardCheck.status == IdCheckStatus.PENDING,
                    IdCardCheck.created_at < datetime.now(UTC) - PENDING_FOR_AT_MOST,
                )
                .limit(100)
                .with_for_update(skip_locked=True)
            )
        ).all()
    )
    photos: list[uuid.UUID | None] = []
    for check in stale:
        check.status = IdCheckStatus.REJECTED
        check.reason = EXPIRED_REASON
        check.decided_at = datetime.now(UTC)
        photos.append(check.media_asset_id)
        check.media_asset_id = None
        record_audit(
            db,
            "verification.id_card_expired",
            target_type="id_check",
            target_id=check.id,
        )
    await db.commit()
    for asset_id in photos:
        await _drop_photo(db, storage, asset_id)
    return len(stale)


async def pending(db: AsyncSession, limit: int = 50) -> list[IdCardCheck]:
    """The operator queue, oldest first: whoever waited longest is seen first."""
    rows = await db.scalars(
        select(IdCardCheck)
        .where(IdCardCheck.status == IdCheckStatus.PENDING)
        .order_by(IdCardCheck.created_at)
        .limit(limit)
    )
    return list(rows.all())
