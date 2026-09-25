"""Public profile data (module ``profiles``).

Nothing private lives in these tables: red flags and onboarding drafts are in
the separate ``private`` schema (``app.db.models.private``), so no query on
these tables can return them by accident. The birth date is stored here
because the profile needs it to compute age, but no public response includes
it (public DTOs expose ``age`` only).
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import Identity, SelectionCategory


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint("username = lower(username)", name="username_lowercase"),
        CheckConstraint("completeness BETWEEN 0 AND 100", name="completeness_range"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # What other students see as this profile's id (random, never the account id).
    public_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        unique=True,
        nullable=False,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    username: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    birth_date: Mapped[date] = mapped_column(Date, nullable=False)
    identity: Mapped[Identity] = mapped_column(str_enum(Identity, "identity"), nullable=False)
    identity_custom: Mapped[str | None] = mapped_column(String(40))
    program: Mapped[str] = mapped_column(String(80), nullable=False)
    year: Mapped[str] = mapped_column(String(40), nullable=False)
    semester: Mapped[str] = mapped_column(String(40), nullable=False)
    graduation_year: Mapped[str] = mapped_column(String(8), nullable=False)
    city: Mapped[str] = mapped_column(String(40), nullable=False)
    campus_location: Mapped[str | None] = mapped_column(String(60))
    intent_id: Mapped[str | None] = mapped_column(String(40))
    intent_custom: Mapped[str | None] = mapped_column(String(100))
    bio: Mapped[str] = mapped_column(String(180), nullable=False)
    completeness: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class ProfilePrompt(Base):
    __tablename__ = "profile_prompts"
    __table_args__ = (
        UniqueConstraint("user_id", "position"),
        CheckConstraint("position BETWEEN 1 AND 3", name="position_range"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("profiles.user_id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    question: Mapped[str] = mapped_column(String(120), nullable=False)
    is_custom: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    answer: Mapped[str] = mapped_column(String(160), nullable=False)


class ProfileSelection(Base):
    """Interests, vibes, campus rhythms and first-hangout ideas: catalogue options
    (validated by the app) or the student's own words (``is_custom``)."""

    __tablename__ = "profile_selections"
    __table_args__ = (
        UniqueConstraint("user_id", "category", "value"),
        Index("ix_profile_selections_category_value", "category", "value"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("profiles.user_id", ondelete="CASCADE"), nullable=False
    )
    category: Mapped[SelectionCategory] = mapped_column(
        str_enum(SelectionCategory, "selection_category"), nullable=False
    )
    value: Mapped[str] = mapped_column(String(60), nullable=False)
    is_custom: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
