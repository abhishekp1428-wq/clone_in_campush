"""Admin authentication and role authorization dependencies (Phase 20, Decision D11).

Ensures:
- Student sessions receive 401/403 on all admin routes.
- Short idle timeout (30 minutes), slid forward on activity.
- Strict role checking (least privilege).
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Cookie, Depends, Header
from sqlalchemy import select

from app.core.deps import SessionDep
from app.core.errors import forbidden, unauthorized
from app.db.enums import AdminRole
from app.db.models.admin import AdminSession, AdminUser

ADMIN_SESSION_COOKIE = "cc_admin_session"
ADMIN_SESSION_IDLE_MINUTES = 30


async def get_current_admin(
    db: SessionDep,
    cc_admin_session: Annotated[str | None, Cookie()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> AdminUser:
    """Authenticates the admin from cookie or Bearer token."""
    token: str | None = None
    if cc_admin_session:
        token = cc_admin_session
    elif authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()

    if not token:
        raise unauthorized("admin_authentication_required", "Admin authentication required.")

    token_hash = hashlib.sha256(token.encode()).hexdigest()
    now = datetime.now(UTC)

    session = await db.scalar(
        select(AdminSession).where(
            AdminSession.token_hash == token_hash,
            AdminSession.expires_at > now,
        )
    )
    if session is None:
        raise unauthorized("admin_session_invalid", "Admin session expired or invalid.")

    admin = await db.get(AdminUser, session.admin_id)
    if admin is None or not admin.is_active:
        raise forbidden("admin_account_inactive", "Admin account is disabled.")

    # Slide idle expiration forward
    session.last_seen_at = now
    session.expires_at = now + timedelta(minutes=ADMIN_SESSION_IDLE_MINUTES)
    await db.commit()

    return admin


CurrentAdminDep = Annotated[AdminUser, Depends(get_current_admin)]


def require_admin_role(*allowed_roles: AdminRole) -> Callable[[AdminUser], AdminUser]:
    """Ensures the admin possesses one of the required roles for least privilege."""

    def checker(admin: CurrentAdminDep) -> AdminUser:
        if admin.role not in allowed_roles:
            raise forbidden(
                "insufficient_permissions",
                f"Role '{admin.role.value}' cannot perform this action.",
            )
        return admin

    return checker


RequireAdminOnly = Annotated[AdminUser, Depends(require_admin_role(AdminRole.ADMIN))]
RequireModerator = Annotated[
    AdminUser, Depends(require_admin_role(AdminRole.ADMIN, AdminRole.MODERATOR))
]
RequireSupportOrAbove = Annotated[
    AdminUser,
    Depends(require_admin_role(AdminRole.ADMIN, AdminRole.MODERATOR, AdminRole.SUPPORT)),
]
