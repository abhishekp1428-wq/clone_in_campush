"""Audit log writer. Records who did what, never private content (no codes,
tokens, red flags or message text)."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.request_context import current_request_id
from app.db.models import AuditLog


def record_audit(
    session: AsyncSession,
    action: str,
    *,
    actor_user_id: uuid.UUID | None = None,
    actor_admin_id: uuid.UUID | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    ip_hash: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Adds an audit row to the current transaction (committed with the change it describes).

    Pass ``actor_user_id`` for a student and ``actor_admin_id`` for an operator:
    they are separate tables, and an admin id in the student column violates
    that foreign key.
    """
    session.add(
        AuditLog(
            actor_user_id=actor_user_id,
            actor_admin_id=actor_admin_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            ip_hash=ip_hash,
            request_id=current_request_id(),
            details=details or {},
        )
    )
