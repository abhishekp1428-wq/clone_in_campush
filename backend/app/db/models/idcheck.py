"""The one-off check that a student really belongs to this campus.

The live check (Phase 6) proves a real person is there. This proves *which*
student: they photograph their college ID or library card, the server reads it
(``app.modules.idcheck``) and answers at once. The photograph is read in memory
and dropped; it is never stored.

``id_card_checks`` keeps each answer (approved, or refused and why).
``student_records`` keeps what the approved card says, every field encrypted,
readable only by the owner's admin role.

``media_asset_id`` and ``decided_by_admin_id`` are from the operator-checked
cards before automatic checking (2026-12); new checks leave them empty.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, LargeBinary, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import IdCardKind, IdCheckStatus


class IdCardCheck(Base):
    __tablename__ = "id_card_checks"
    __table_args__ = (
        # The operator queue: oldest pending first.
        Index("ix_id_card_checks_status_created_at", "status", "created_at"),
        Index("ix_id_card_checks_user_id_created_at", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[IdCardKind] = mapped_column(str_enum(IdCardKind, "id_card_kind"), nullable=False)
    # Cleared when the decision is made; the image is deleted with it.
    media_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("media_assets.id", ondelete="SET NULL")
    )
    status: Mapped[IdCheckStatus] = mapped_column(
        str_enum(IdCheckStatus, "id_check_status"), nullable=False, default=IdCheckStatus.PENDING
    )
    # Which operator decided, and why if they refused. The reason is shown to
    # the student, so it must say what to do differently.
    decided_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("admin_users.id", ondelete="SET NULL")
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Why a card was refused, as a code the app explains (``idcheck.rules``).
    reason: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class StudentRecord(Base):
    """What the student's approved card says. One per account.

    Every personal field is encrypted (``FieldCipher``, purpose
    ``student_record.<field>``, bound to the student's id), so a copy of the
    database alone reads nothing, and only the admin console's owner role
    decrypts it. ``roll_fingerprint`` is a keyed one-way scramble of the roll
    number, unique, so one card can't prove two accounts; it can't be turned
    back into the number.
    """

    __tablename__ = "student_records"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[IdCardKind] = mapped_column(
        str_enum(IdCardKind, "student_record_kind"), nullable=False
    )
    roll_fingerprint: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    roll_number: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    name: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    father_name: Mapped[bytes | None] = mapped_column(LargeBinary)
    course: Mapped[bytes | None] = mapped_column(LargeBinary)
    branch: Mapped[bytes | None] = mapped_column(LargeBinary)
    date_of_birth: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    # Read off the card (college ID) or typed by the student (library card).
    date_of_birth_from_card: Mapped[bool] = mapped_column(Boolean, nullable=False)
    mobile: Mapped[bytes | None] = mapped_column(LargeBinary)
    father_mobile: Mapped[bytes | None] = mapped_column(LargeBinary)
    valid_until: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    # In the clear: when the card stops being valid is needed to ask for a new
    # one, and says nothing about who the student is.
    card_valid_until: Mapped[date] = mapped_column(Date, nullable=False)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class FaceReference(Base):
    """The live check's face, as 128 numbers (``app.modules.faces``), encrypted.

    Not a photo and can't be turned back into one. Profile photos are compared
    with it. Replaced by each passed live check, deleted with the account.
    """

    __tablename__ = "face_references"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    reference: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    model: Mapped[str] = mapped_column(String(40), nullable=False)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()
