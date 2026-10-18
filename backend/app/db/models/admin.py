"""Admin and operator accounts and sessions (Phase 20, AD1 to AD8, Decision D11).

Separate allow-listed admin accounts managed by the CLI.
Sign-in needs the account's enrolled TOTP code (see `app.modules.admin.totp`)
and the session has a short idle timeout.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import AdminRole


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False, index=True)
    role: Mapped[AdminRole] = mapped_column(
        str_enum(AdminRole, "admin_role"), nullable=False, default=AdminRole.MODERATOR
    )
    totp_secret: Mapped[str] = mapped_column(String(64), nullable=False)
    # The last TOTP step this account signed in with. A code is refused once
    # its step is spent, so watching an operator type one does not leave it
    # usable for the rest of its 30-second window.
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class AdminSession(Base):
    """Short-lived admin browser session (30-minute idle timeout)."""

    __tablename__ = "admin_sessions"
    __table_args__ = (Index("ix_admin_sessions_token_hash", "token_hash", unique=True),)

    id: Mapped[uuid.UUID] = uuid_pk()
    admin_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("admin_users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = created_at_column()
