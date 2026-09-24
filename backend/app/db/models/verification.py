"""Human (liveness) verification sessions (module ``verification``)."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, uuid_pk
from app.db.enums import LivenessProvider, LivenessStatus


class LivenessSession(Base):
    """One liveness check attempt. The provider session id is bound to exactly one
    user; a decided session can't be reused or re-decided."""

    __tablename__ = "liveness_sessions"
    __table_args__ = (
        UniqueConstraint("provider", "provider_session_id"),
        Index("ix_liveness_sessions_user_id_created_at", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[LivenessProvider] = mapped_column(
        str_enum(LivenessProvider, "liveness_provider"), nullable=False
    )
    provider_session_id: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[LivenessStatus] = mapped_column(
        str_enum(LivenessStatus, "liveness_status"), nullable=False, default=LivenessStatus.CREATED
    )
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    failure_reason: Mapped[str | None] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()
