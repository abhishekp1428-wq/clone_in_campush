"""The one-off check that a student really belongs to this campus.

The live check (Phase 6) proves a real person is there. This proves *which*
person: they photograph their college ID or library card and an operator looks
at it.

The photograph carries a name, a roll number and often a date of birth, so it
is held for exactly as long as the decision takes. ``media_asset_id`` is
cleared and the image deleted the moment an operator approves or rejects, and
no student-facing endpoint ever returns it. What survives is the decision.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String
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
    reason: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()
