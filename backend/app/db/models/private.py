"""Private data, kept in the separate PostgreSQL schema ``private``.

* ``private.red_flags``: a student's red flags. **Never** returned to anyone
  but their owner (Phase 0 BR-16). Free text is stored encrypted.
* ``private.onboarding_drafts``: the in-progress onboarding answers (which
  include red flags), stored encrypted, deleted when onboarding completes.

Only the ``profiles`` module's private-preferences and onboarding services may
import this file. A test enforces that rule.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Integer,
    LargeBinary,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import PRIVATE_SCHEMA, Base, created_at_column, updated_at_column, uuid_pk


class PrivateRedFlag(Base):
    __tablename__ = "red_flags"
    __table_args__ = (
        UniqueConstraint("user_id", "red_flag_id"),
        CheckConstraint(
            "(red_flag_id IS NOT NULL) <> (custom_text_encrypted IS NOT NULL)",
            name="exactly_one_value",
        ),
        {"schema": PRIVATE_SCHEMA},
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # One of the catalogue ids (e.g. "flaky"), or NULL for the student's own words.
    red_flag_id: Mapped[str | None] = mapped_column(String(40))
    custom_text_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = created_at_column()


class OnboardingDraft(Base):
    __tablename__ = "onboarding_drafts"
    __table_args__ = (
        CheckConstraint("step_index >= 0", name="step_index_non_negative"),
        {"schema": PRIVATE_SCHEMA},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    phase: Mapped[str] = mapped_column(String(16), nullable=False)
    step_index: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    data_encrypted: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()
