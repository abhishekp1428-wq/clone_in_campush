"""Identity: users, sign-in identities, one-time-code challenges, sessions (module ``auth``)."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import AuthProvider, UserStatus


class User(Base):
    """An account. Created only after the email address was proven (one-time code or
    a verified Google identity). College membership lives in ``college_memberships``."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        CheckConstraint("bonus_swaps >= 0", name="bonus_swaps_non_negative"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    status: Mapped[UserStatus] = mapped_column(
        str_enum(UserStatus, "user_status"), nullable=False, default=UserStatus.ACTIVE
    )
    # Set only by the server after an authoritative liveness result (Phase 6).
    human_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Extra swaps earned (an approved ID check, an invited friend joining). They
    # never expire and are spent only once the plan's own swaps have run out.
    # Every addition is in ``swap_bonuses``; this is the balance.
    bonus_swaps: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # The student's own code for inviting friends, made the first time it's asked
    # for; and, for a student who joined with someone's code, whose and when.
    invite_code: Mapped[str | None] = mapped_column(String(12), unique=True)
    invited_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    invited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The app's last check-in (Discover puts recently active students first), and
    # the streak of India days in a row ending on `streak_day`.
    last_active_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    streak_days: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default="0"
    )
    streak_day: Mapped[date | None] = mapped_column(Date)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class DeletedAccount(Base):
    """A deleted account's email, as a keyed one-way scramble, and when: the same
    address waits 30 days to re-join (``app/modules/users/deletion.py``)."""

    __tablename__ = "deleted_accounts"

    email_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    deleted_at: Mapped[datetime] = created_at_column()


class AuthIdentity(Base):
    """A way to sign in to a user: an email address proven by code, or a Google account."""

    __tablename__ = "auth_identities"
    __table_args__ = (UniqueConstraint("provider", "subject"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[AuthProvider] = mapped_column(
        str_enum(AuthProvider, "auth_provider"), nullable=False
    )
    # Email address for email_otp; Google's stable "sub" for google.
    subject: Mapped[str] = mapped_column(String(320), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class OtpChallenge(Base):
    """One emailed sign-in code. Only an HMAC of the code is stored; it is single use,
    expires, and allows a limited number of attempts."""

    __tablename__ = "otp_challenges"
    __table_args__ = (
        Index("ix_otp_challenges_email_created_at", "email", "created_at"),
        CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        CheckConstraint("sends >= 1", name="sends_positive"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    sends: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    last_sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    invalidated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ip_hash: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = created_at_column()


class UserSession(Base):
    """A signed-in browser. The cookie holds a random token; only its SHA-256 is stored."""

    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(256))
    ip_hash: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = created_at_column()
