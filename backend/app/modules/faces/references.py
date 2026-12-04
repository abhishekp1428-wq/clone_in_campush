"""Keeping a student's face reference, and checking the photos they already have.

A reference is made from the live check's straight-on photo when the check
passes, and replaces any earlier one. Photos added afterwards are checked as
they are processed (``media.worker``). Photos already on the profile when the
reference is made, which is everyone at the 2026-12 reset, are checked once,
in the background, through the outbox (``FACES_RECHECK``): one that isn't the
student comes off the profile, and they are told why.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.crypto import FieldCipher
from app.core.logging import get_logger
from app.db.database import Database
from app.db.enums import MediaStatus, NotificationKind
from app.db.models import FaceReference, MediaAsset, Notification, ProfilePhoto
from app.infra.outbox import OutboxDispatcher, OutboxMessage, emit
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.faces.matcher import FaceMatcher, Verdict, seal, unseal

log = get_logger(__name__)

FACE_PURPOSE = "face_reference"
FACES_RECHECK = "faces.recheck"


async def save(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID, reference: bytes, model: str
) -> None:
    """Stores (or replaces) the reference and asks for the profile's photos to be
    checked against it. The caller commits."""
    sealed = cipher.encrypt(seal(reference), purpose=FACE_PURPOSE, owner=str(user_id))
    now = datetime.now(UTC)
    await db.execute(
        insert(FaceReference)
        .values(user_id=user_id, reference=sealed, model=model)
        .on_conflict_do_update(
            index_elements=[FaceReference.user_id],
            set_={"reference": sealed, "model": model, "updated_at": now},
        )
    )
    emit(db, FACES_RECHECK, {"userId": str(user_id)})


async def load(db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID) -> bytes | None:
    stored = await db.get(FaceReference, user_id)
    if stored is None:
        return None
    return unseal(cipher.decrypt(stored.reference, purpose=FACE_PURPOSE, owner=str(user_id)))


async def recheck_profile(
    database: Database,
    storage: ObjectStorage,
    cipher: FieldCipher,
    matcher: FaceMatcher,
    user_id: uuid.UUID,
) -> int:
    """Checks the photos already on a profile. Returns how many came off."""
    async with database.session() as db:
        reference = await load(db, cipher, user_id)
        if reference is None:
            return 0
        rows = (
            await db.execute(
                select(MediaAsset)
                .join(ProfilePhoto, ProfilePhoto.media_asset_id == MediaAsset.id)
                .where(ProfilePhoto.user_id == user_id, MediaAsset.status == MediaStatus.READY)
            )
        ).scalars()
        assets = list(rows.all())

    verdicts: dict[uuid.UUID, str] = {}
    for asset in assets:
        key = (asset.variants or {}).get("large") or (asset.variants or {}).get("poster")
        if not key:
            continue
        try:
            image = await storage.read(key, 25 * 1024 * 1024)
        except ObjectStorageError:
            raise  # retried by the outbox
        if image is None:
            continue
        found = await asyncio.to_thread(matcher.compare, image, reference)
        verdicts[asset.id] = found.verdict.value

    removed = 0
    async with database.session() as db:
        for asset_id, verdict in verdicts.items():
            photo = await db.get(MediaAsset, asset_id, with_for_update=True)
            if photo is None or photo.status is not MediaStatus.READY:
                continue
            photo.moderation = {**(photo.moderation or {}), "face": verdict}
            if verdict != Verdict.NOT_YOU:
                continue
            await db.execute(
                delete(ProfilePhoto).where(
                    ProfilePhoto.user_id == user_id, ProfilePhoto.media_asset_id == asset_id
                )
            )
            photo.status = MediaStatus.DELETED
            photo.deleted_at = datetime.now(UTC)
            removed += 1
        if removed:
            await _renumber(db, user_id)
            await db.execute(
                insert(Notification)
                .values(
                    user_id=user_id,
                    kind=NotificationKind.PROFILE,
                    source_id=f"photos-not-you:{datetime.now(UTC).date().isoformat()}",
                    title="A photo came off your profile",
                    body=(
                        "It didn't look like you in your live check. Your photos need to show you."
                    ),
                )
                .on_conflict_do_nothing(constraint="uq_notifications_user_id_kind_source_id")
            )
            record_audit(
                db,
                "profile.photos_not_you",
                target_type="user",
                target_id=user_id,
                details={"removed": removed},
            )
        await db.commit()
    log.info("profile_faces_rechecked", checked=len(verdicts), removed=removed)
    return removed


async def _renumber(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Closes the gaps left by removed photos, so the first is first again."""
    kept = list(
        (
            await db.scalars(
                select(ProfilePhoto)
                .where(ProfilePhoto.user_id == user_id)
                .order_by(ProfilePhoto.position)
            )
        ).all()
    )
    # The position rule is checked at commit, so shifting them up is safe.
    for position, photo in enumerate(kept):
        photo.position = position


def register(
    dispatcher: OutboxDispatcher,
    database: Database,
    storage: ObjectStorage,
    cipher: FieldCipher,
    matcher: FaceMatcher,
) -> None:
    async def recheck(message: OutboxMessage) -> None:
        await recheck_profile(
            database, storage, cipher, matcher, uuid.UUID(str(message.payload["userId"]))
        )

    dispatcher.register(FACES_RECHECK, recheck)
