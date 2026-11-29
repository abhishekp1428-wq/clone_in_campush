"""Human (liveness) verification sessions (module ``verification``)."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, uuid_pk
from app.db.enums import LivenessProvider, LivenessStatus


class LivenessSession(Base):
    """One check attempt: the moves the server asked for, bound to exactly one
    user. A decided session can't be reused or re-decided."""

    __tablename__ = "liveness_sessions"
    __table_args__ = (Index("ix_liveness_sessions_user_id_created_at", "user_id", "created_at"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[LivenessProvider] = mapped_column(
        str_enum(LivenessProvider, "liveness_provider"), nullable=False
    )
    # The moves, in order (``turn_left``, ``blink``…). Empty on checks made
    # before the server chose them.
    challenges: Mapped[list[str]] = mapped_column(
        ARRAY(String(16)), nullable=False, server_default="{}"
    )
    status: Mapped[LivenessStatus] = mapped_column(
        str_enum(LivenessStatus, "liveness_status"), nullable=False, default=LivenessStatus.CREATED
    )
    failure_reason: Mapped[str | None] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
