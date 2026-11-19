"""Server-side sessions.

The browser holds a 256-bit random token in an ``HttpOnly`` cookie
(``SameSite=Lax``, ``Secure`` when deployed). The database holds only its
SHA-256. Sessions expire after ``SESSION_TTL_DAYS`` of inactivity: activity
slides the expiry forward (at most once a day, to limit writes) and re-sends
the cookie with the new lifetime. However busy, a session ends
``SESSION_MAX_DAYS`` after it began, so a copied cookie used now and then
can't last for ever. Logout revokes the row immediately.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import Response
from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import new_token, sha256_hex
from app.db.database import Database
from app.db.enums import UserStatus
from app.db.models import User, UserSession

_REFRESH_AFTER = timedelta(days=1)
# Outbox topic: a session ended (logout); its realtime connections close.
SESSION_REVOKED = "session.revoked"
# Ended sessions are kept this long (an incident can still be traced to the
# browser), then deleted.
KEEP_ENDED_SESSIONS = timedelta(days=30)
PRUNE_CHUNK = 5000


@dataclass(frozen=True)
class ResolvedSession:
    session_id: uuid.UUID
    user: User
    # Its expiry is due to slide forward (``refresh_session``).
    due_refresh: bool
    created_at: datetime


def _ttl(settings: Settings) -> timedelta:
    return timedelta(days=settings.session_ttl_days)


def _ends_by(created_at: datetime, settings: Settings) -> datetime:
    return created_at + timedelta(days=settings.session_max_days)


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
    """The live session behind ``token``, or None. Reads only: sliding the
    expiry is ``refresh_session``'s, in a transaction of its own, so resolving
    a session never commits whatever else the caller's transaction holds."""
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
    if now >= _ends_by(user_session.created_at, settings):
        return None
    if user.status is not UserStatus.ACTIVE:
        return None
    return ResolvedSession(
        session_id=user_session.id,
        user=user,
        due_refresh=now - user_session.last_seen_at >= _REFRESH_AFTER,
        created_at=user_session.created_at,
    )


async def refresh_session(
    database: Database, resolved: ResolvedSession, settings: Settings
) -> None:
    """Slides a session's expiry forward, never past its absolute end."""
    now = datetime.now(UTC)
    async with database.session() as db:
        await db.execute(
            update(UserSession)
            .where(UserSession.id == resolved.session_id, UserSession.revoked_at.is_(None))
            .values(
                last_seen_at=now,
                expires_at=min(now + _ttl(settings), _ends_by(resolved.created_at, settings)),
            )
        )
        await db.commit()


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


async def session_is_live(db: AsyncSession, session_id: uuid.UUID, settings: Settings) -> bool:
    """Whether a session (already resolved once, e.g. by a realtime connection) still
    counts: not revoked, expired or past its absolute end, and its account still active."""
    row = (
        await db.execute(
            select(
                UserSession.revoked_at, UserSession.expires_at, UserSession.created_at, User.status
            )
            .join(User, User.id == UserSession.user_id)
            .where(UserSession.id == session_id)
        )
    ).one_or_none()
    if row is None:
        return False
    revoked_at, expires_at, created_at, status = row
    now = datetime.now(UTC)
    return (
        revoked_at is None
        and expires_at > now
        and now < _ends_by(created_at, settings)
        and status is UserStatus.ACTIVE
    )


async def prune_sessions(db: AsyncSession) -> int:
    """Deletes sessions that ended (revoked or expired) over ``KEEP_ENDED_SESSIONS`` ago."""
    cutoff = datetime.now(UTC) - KEEP_ENDED_SESSIONS
    ended = (
        select(UserSession.id)
        .where(or_(UserSession.revoked_at < cutoff, UserSession.expires_at < cutoff))
        .limit(PRUNE_CHUNK)
        .scalar_subquery()
    )
    deleted = await db.execute(
        delete(UserSession).where(UserSession.id.in_(ended)).returning(UserSession.id)
    )
    count = len(deleted.all())
    await db.commit()
    return count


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
