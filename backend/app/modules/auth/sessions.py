"""Server-side sessions.

The browser holds a 256-bit random token in an ``HttpOnly`` cookie
(``SameSite=Lax``, ``Secure`` when deployed). The database holds only its
SHA-256. Sessions expire after ``SESSION_TTL_DAYS`` of inactivity: activity
slides the expiry forward (at most once a day, to limit writes) and re-sends
the cookie with the new lifetime. Logout revokes the row immediately.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import new_token, sha256_hex
from app.db.enums import UserStatus
from app.db.models import User, UserSession

_REFRESH_AFTER = timedelta(days=1)
# Outbox topic: a session ended (logout); its realtime connections close.
SESSION_REVOKED = "session.revoked"


@dataclass(frozen=True)
class ResolvedSession:
    session_id: uuid.UUID
    user: User
    refreshed: bool


def _ttl(settings: Settings) -> timedelta:
    return timedelta(days=settings.session_ttl_days)


def create_session(
    db: AsyncSession,
    user_id: uuid.UUID,
    settings: Settings,
    *,
    user_agent: str | None,
    ip_hash: str | None,
) -> str:
    """Adds a session to the current transaction and returns the raw cookie token."""
    token = new_token(32)
    now = datetime.now(UTC)
    db.add(
        UserSession(
            user_id=user_id,
            token_hash=sha256_hex(token),
            expires_at=now + _ttl(settings),
            last_seen_at=now,
            user_agent=(user_agent or "")[:256] or None,
            ip_hash=ip_hash,
        )
    )
    return token


async def resolve_session(
    db: AsyncSession, token: str, settings: Settings
) -> ResolvedSession | None:
    row = (
        await db.execute(
            select(UserSession, User)
            .join(User, User.id == UserSession.user_id)
            .where(UserSession.token_hash == sha256_hex(token))
        )
    ).one_or_none()
    if row is None:
        return None
    user_session, user = row
    now = datetime.now(UTC)
    if user_session.revoked_at is not None or user_session.expires_at <= now:
        return None
    if user.status is not UserStatus.ACTIVE:
        return None
    refreshed = False
    if now - user_session.last_seen_at >= _REFRESH_AFTER:
        user_session.last_seen_at = now
        user_session.expires_at = now + _ttl(settings)
        await db.commit()
        refreshed = True
    return ResolvedSession(session_id=user_session.id, user=user, refreshed=refreshed)


@dataclass(frozen=True)
class RevokedSession:
    session_id: uuid.UUID
    user_id: uuid.UUID


async def revoke_session(db: AsyncSession, token: str) -> RevokedSession | None:
    row = (
        await db.execute(
            update(UserSession)
            .where(UserSession.token_hash == sha256_hex(token), UserSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
            .returning(UserSession.id, UserSession.user_id)
        )
    ).first()
    return RevokedSession(session_id=row[0], user_id=row[1]) if row else None


async def session_is_live(db: AsyncSession, session_id: uuid.UUID) -> bool:
    """Whether a session (already resolved once, e.g. by a realtime connection) still
    counts: not revoked or expired, and its account still active."""
    row = (
        await db.execute(
            select(UserSession.revoked_at, UserSession.expires_at, User.status)
            .join(User, User.id == UserSession.user_id)
            .where(UserSession.id == session_id)
        )
    ).one_or_none()
    if row is None:
        return False
    revoked_at, expires_at, status = row
    return revoked_at is None and expires_at > datetime.now(UTC) and status is UserStatus.ACTIVE


def set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=int(_ttl(settings).total_seconds()),
        httponly=True,
        secure=settings.effective_session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        domain=settings.session_cookie_domain,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.effective_session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        domain=settings.session_cookie_domain,
        path="/",
    )
