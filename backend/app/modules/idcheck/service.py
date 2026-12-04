"""Checking a college ID or library card, at once, with nobody in the loop.

The address proved the campus; the card proves the student. The student
photographs their card in the app and the answer comes back in seconds:

1. the photo is opened in memory (never written anywhere) and read by the card
   reader (Amazon Rekognition DetectText), turned on its side if the first
   reading finds no card;
2. on a library card, the barcode is read too (``barcode``);
3. ``rules.judge`` decides: a MITS card of the kind chosen, whose roll number
   is the one in the student's address and whose name starts with the address's
   initials, still valid, a matching barcode, and a student of 18 or more;
4. an approved card's details are stored encrypted in ``student_records``
   (owner's eyes only), the account is marked verified and the bonus swaps
   given, in one commit. One card proves one account: its roll number's keyed
   fingerprint is unique.

The photo is dropped when the request ends, approved or not. Nothing in any
response, log or audit entry carries what the card says.
"""

from __future__ import annotations

import asyncio
import io
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone

from PIL import Image, ImageOps, UnidentifiedImageError
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.crypto import FieldCipher
from app.core.errors import AppError, conflict, not_found, service_unavailable
from app.core.logging import get_logger
from app.core.rate_limit import RateLimiter
from app.core.security import keyed_hash
from app.db.enums import IdCardKind, IdCheckStatus, SwapBonusReason
from app.db.models import IdCardCheck, StudentRecord, User
from app.modules.idcheck import barcode, rules
from app.modules.idcheck.parse import CardReading, read_card
from app.modules.idcheck.reader import CardReader, CardReaderUnavailableError
from app.modules.idcheck.roll import from_address
from app.modules.idcheck.schemas import IdCheckOut
from app.modules.likes import bonuses
from app.modules.notifications import service as notifications

log = get_logger(__name__)

INDIA = timezone(timedelta(hours=5, minutes=30), "IST")
# The phone sends 1600 pixels on the long side; the reader gets no more than this.
READ_SIDE = 1600
# Smaller than this, the card's text can't be read.
MIN_SIDE = 480
# How long one request may hold a student's check while their card is read.
READING_SECONDS = 60


@dataclass(frozen=True)
class CardPhoto:
    picture: Image.Image
    jpeg: bytes


def fingerprint(secret: str, roll: str) -> str:
    """The keyed, one-way stand-in for a roll number that makes it unique."""
    return keyed_hash(secret, "roll-number", roll)


def _today() -> date:
    return datetime.now(INDIA).date()


def _unusable() -> AppError:
    return AppError(422, "photo_unusable", rules.MESSAGES["photo_unusable"])


def _open(photo: bytes) -> CardPhoto:
    try:
        with Image.open(io.BytesIO(photo)) as opened:
            picture = ImageOps.exif_transpose(opened).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise _unusable() from None
    if min(picture.size) < MIN_SIDE:
        raise _unusable()
    picture.thumbnail((READ_SIDE, READ_SIDE))
    return CardPhoto(picture, _jpeg(picture))


def _jpeg(picture: Image.Image) -> bytes:
    out = io.BytesIO()
    picture.save(out, "JPEG", quality=90)
    return out.getvalue()


def _usable(reading: CardReading) -> bool:
    return reading.looks_like_mits and reading.kind is not None


async def _read(reader: CardReader, photo: CardPhoto, address: str) -> CardReading:
    """Reads the card upright, then on its sides if that finds no card."""
    reading = read_card(await reader.read(photo.jpeg, address))
    if _usable(reading):
        return reading
    best = reading
    for turn in (Image.Transpose.ROTATE_90, Image.Transpose.ROTATE_270):
        turned = await asyncio.to_thread(_jpeg, photo.picture.transpose(turn))
        attempt = read_card(await reader.read(turned, address))
        if _usable(attempt):
            return attempt
        if attempt.characters > best.characters:
            best = attempt
    return best


async def latest(db: AsyncSession, user_id: uuid.UUID) -> IdCardCheck | None:
    found: IdCardCheck | None = await db.scalar(
        select(IdCardCheck)
        .where(IdCardCheck.user_id == user_id)
        .order_by(IdCardCheck.created_at.desc())
        .limit(1)
    )
    return found


def view(check: IdCardCheck | None, *, verified: bool = True) -> IdCheckOut:
    if check is None:
        return IdCheckOut(status="none")
    if check.status is IdCheckStatus.APPROVED and not verified:
        # Approved once, but that card's validity has since ended.
        return IdCheckOut(
            status="none",
            kind=check.kind,
            reason="card_lapsed",
            message=rules.message_for("card_lapsed"),
        )
    refused = check.status is IdCheckStatus.REJECTED
    return IdCheckOut(
        status=check.status,
        kind=check.kind,
        reason=check.reason if refused else None,
        message=rules.message_for(check.reason) if refused else None,
        submitted_at=check.created_at,
        decided_at=check.decided_at,
    )


def _seal(cipher: FieldCipher, user_id: uuid.UUID, field: str, value: str) -> bytes:
    return cipher.encrypt(value, purpose=f"student_record.{field}", owner=str(user_id))


def _seal_optional(
    cipher: FieldCipher, user_id: uuid.UUID, field: str, value: str | None
) -> bytes | None:
    return None if value is None else _seal(cipher, user_id, field, value)


async def submit(
    db: AsyncSession,
    *,
    reader: CardReader,
    cipher: FieldCipher,
    limiter: RateLimiter,
    secret: str,
    user_id: uuid.UUID,
    kind: IdCardKind,
    photo: bytes,
    typed_date_of_birth: date | None,
    ip_hash: str | None,
) -> IdCheckOut:
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if user.id_verified_at is not None:
        raise conflict("id_check_done", "You're already verified.")
    email = user.email
    card = await asyncio.to_thread(_open, photo)
    await db.rollback()  # no transaction held while the card is read

    key = f"idcheck:reading:{user_id}"
    try:
        claimed = bool(await limiter.client.set(key, "1", nx=True, ex=READING_SECONDS))
    except RedisError as exc:
        raise service_unavailable(
            "id_check_unavailable", rules.MESSAGES["reader_unavailable"]
        ) from exc
    if not claimed:
        raise AppError(
            409, "id_check_in_progress", "Still checking your card. One moment.", retry_after=2
        )
    try:
        try:
            reading = await _read(reader, card, email)
        except CardReaderUnavailableError as exc:
            raise service_unavailable(
                "id_check_unavailable", rules.MESSAGES["reader_unavailable"]
            ) from exc
        codes = (
            await asyncio.to_thread(barcode.roll_numbers_in, card.picture)
            if kind is IdCardKind.LIBRARY_CARD
            else []
        )
        outcome = rules.judge(
            reading,
            address=from_address(email),
            chosen=kind,
            typed_date_of_birth=typed_date_of_birth,
            barcodes=codes,
            today=_today(),
        )
        return await _record(db, cipher, secret, user_id, kind, reading, outcome, ip_hash)
    finally:
        try:
            await limiter.client.delete(key)
        except RedisError:
            log.warning("id_check_claim_not_released")  # it lapses on its own


async def _record(
    db: AsyncSession,
    cipher: FieldCipher,
    secret: str,
    user_id: uuid.UUID,
    kind: IdCardKind,
    reading: CardReading,
    outcome: rules.Outcome,
    ip_hash: str | None,
) -> IdCheckOut:
    now = datetime.now(UTC)
    reason = outcome.reason
    print_ = fingerprint(secret, reading.roll.text) if reading.roll is not None else None
    if reason is None and print_ is not None:
        holder = await db.scalar(
            select(StudentRecord.user_id).where(StudentRecord.roll_fingerprint == print_)
        )
        if holder is not None and holder != user_id:
            reason = "card_in_use"

    user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if user.id_verified_at is not None:  # another request got there first
        raise conflict("id_check_done", "You're already verified.")

    check = IdCardCheck(
        id=uuid.uuid4(),
        user_id=user_id,
        kind=kind,
        status=IdCheckStatus.REJECTED if reason else IdCheckStatus.APPROVED,
        reason=reason,
        decided_at=now,
    )
    db.add(check)
    if reason is None:
        roll, name, valid = reading.roll, reading.name, reading.valid_until
        born = outcome.date_of_birth
        if roll is None or name is None or valid is None or born is None or print_ is None:
            raise AssertionError("an accepted card has a roll, name, validity and birth date")
        await db.merge(
            StudentRecord(
                user_id=user_id,
                kind=kind,
                roll_fingerprint=print_,
                roll_number=_seal(cipher, user_id, "roll_number", roll.text),
                name=_seal(cipher, user_id, "name", name),
                father_name=_seal_optional(cipher, user_id, "father_name", reading.father_name),
                course=_seal_optional(cipher, user_id, "course", reading.course),
                branch=_seal_optional(cipher, user_id, "branch", reading.branch),
                date_of_birth=_seal(cipher, user_id, "date_of_birth", born.isoformat()),
                date_of_birth_from_card=kind is IdCardKind.COLLEGE_ID,
                mobile=_seal_optional(cipher, user_id, "mobile", reading.mobile),
                father_mobile=_seal_optional(
                    cipher, user_id, "father_mobile", reading.father_mobile
                ),
                valid_until=_seal(
                    cipher, user_id, "valid_until", reading.valid_until_text or valid.isoformat()
                ),
                card_valid_until=valid,
                verified_at=now,
            )
        )
        user.id_verified_at = now
        if await bonuses.grant(db, user_id, SwapBonusReason.ID_VERIFIED, bonuses.ID_VERIFIED_BONUS):
            await notifications.bonus(
                db,
                user_id,
                bonuses.ID_VERIFIED_BONUS,
                "Your college ID was checked.",
                ref="id-verified",
            )
    record_audit(
        db,
        "verification.id_card_checked",
        actor_user_id=user_id,
        target_type="id_check",
        target_id=check.id,
        ip_hash=ip_hash,
        # The kind and the answer only. What the card says never reaches the log.
        details={"kind": kind.value, "approved": reason is None, "reason": reason},
    )
    try:
        await db.commit()
    except IntegrityError:
        # The same card approved for another account in the same moment.
        await db.rollback()
        if reason is not None:
            raise
        refused = rules.Outcome("card_in_use")
        return await _record(db, cipher, secret, user_id, kind, reading, refused, ip_hash)
    log.info("id_card_checked", approved=reason is None, reason=reason, kind=kind.value)
    return view(check)


async def retire_expired_cards(db: AsyncSession) -> int:
    """Cards past their Valid Upto date: the record goes and the student is asked
    for their current card next time they open the app."""
    today = _today()
    expired = list(
        (
            await db.scalars(
                select(StudentRecord)
                .where(StudentRecord.card_valid_until < today)
                .limit(200)
                .with_for_update(skip_locked=True)
            )
        ).all()
    )
    for record in expired:
        user = await db.get(User, record.user_id, with_for_update=True)
        if user is not None:
            user.id_verified_at = None
        await db.delete(record)
        record_audit(
            db, "verification.id_card_lapsed", target_type="user", target_id=record.user_id
        )
    await db.commit()
    return len(expired)


async def record_of(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID
) -> dict[str, object] | None:
    """An approved card's details, decrypted: for the owner's admin view only."""
    found = await db.get(StudentRecord, user_id)
    if found is None:
        return None

    def read(field: str, value: bytes | None) -> str | None:
        if value is None:
            return None
        return cipher.decrypt(value, purpose=f"student_record.{field}", owner=str(user_id))

    return {
        "kind": found.kind,
        "name": read("name", found.name),
        "father_name": read("father_name", found.father_name),
        "roll_number": read("roll_number", found.roll_number),
        "course": read("course", found.course),
        "branch": read("branch", found.branch),
        "date_of_birth": read("date_of_birth", found.date_of_birth),
        "date_of_birth_from_card": found.date_of_birth_from_card,
        "mobile": read("mobile", found.mobile),
        "father_mobile": read("father_mobile", found.father_mobile),
        "valid_until": read("valid_until", found.valid_until),
        "verified_at": found.verified_at,
    }
