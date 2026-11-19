"""Admin authentication and role authorization dependencies (Phase 20, Decision D11).

Ensures:
- Student sessions receive 401/403 on all admin routes.
- Short idle timeout (30 minutes), slid forward on activity, and an absolute
  limit (8 hours) that activity can't extend: a stolen cookie kept busy would
  otherwise never expire.
- Signing out ends the session on the server, not just in the browser.
- The cookie is the only credential. Caddy strips ``Authorization`` after its
  password gate, so a Bearer token could never reach the API in production;
  accepting one here would only be a second way in to defend.
- Strict role checking (least privilege).
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Cookie, Depends
from sqlalchemy import select

from app.core.deps import SessionDep
from app.core.errors import forbidden, unauthorized
from app.db.enums import AdminRole
from app.db.models.admin import AdminSession, AdminUser

ADMIN_SESSION_COOKIE = "cc_admin_session"
ADMIN_SESSION_IDLE_MINUTES = 30
ADMIN_SESSION_MAX_HOURS = 8


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def session_expiry(created_at: datetime, now: datetime) -> datetime:
    """When a session used ``now`` lapses: the idle timeout, never past the absolute limit."""
    return min(
        now + timedelta(minutes=ADMIN_SESSION_IDLE_MINUTES),
        created_at + timedelta(hours=ADMIN_SESSION_MAX_HOURS),
    )


@dataclass(frozen=True)
class SignedInAdmin:
    admin: AdminUser
    session: AdminSession


async def get_admin_session(
    db: SessionDep,
    cc_admin_session: Annotated[str | None, Cookie()] = None,
) -> SignedInAdmin:
    """The admin behind the session cookie, with the session itself."""
    if not cc_admin_session:
        raise unauthorized("admin_authentication_required", "Admin authentication required.")

    now = datetime.now(UTC)
    session = await db.scalar(
        select(AdminSession).where(
            AdminSession.token_hash == token_hash(cc_admin_session),
            AdminSession.expires_at > now,
        )
    )
    if session is None:
        raise unauthorized("admin_session_invalid", "Admin session expired or invalid.")
    expires_at = session_expiry(session.created_at, now)
    if expires_at <= now:
        # Past the absolute limit, however recently it was used.
        await db.delete(session)
        await db.commit()
        raise unauthorized("admin_session_invalid", "Admin session expired or invalid.")

    admin = await db.get(AdminUser, session.admin_id)
    if admin is None or not admin.is_active:
        raise forbidden("admin_account_inactive", "Admin account is disabled.")

    # Slide the idle expiry forward, up to the absolute limit.
    session.last_seen_at = now
    session.expires_at = expires_at
    await db.commit()

    return SignedInAdmin(admin=admin, session=session)


SignedInAdminDep = Annotated[SignedInAdmin, Depends(get_admin_session)]


async def get_current_admin(signed_in: SignedInAdminDep) -> AdminUser:
    return signed_in.admin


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
