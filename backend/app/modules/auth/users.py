"""User lookup and creation during sign-in."""

from __future__ import annotations

from datetime import UTC, datetime

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import forbidden, unprocessable
from app.db.enums import AuthProvider, UserStatus
from app.db.models import AuthIdentity, User
from app.modules.users import deletion


def normalize_email(raw: str) -> str:
    """Syntax check + normalisation (Unicode NFC, IDNA, lower-case).
    The whole address is lower-cased: college mail systems treat it case-insensitively."""
    try:
        result = validate_email(raw.strip(), check_deliverability=False)
    except EmailNotValidError as exc:
        raise unprocessable(
            "invalid_email", "Enter a valid email address.", fields={"email": "invalid"}
        ) from exc
    return result.normalized.lower()


def ensure_active(user: User) -> None:
    if user.status is UserStatus.SUSPENDED:
        raise forbidden("account_suspended", "This account is suspended.")
    if user.status is UserStatus.BANNED:
        raise forbidden("account_banned", "This account was closed for breaking the guidelines.")
    if user.status is UserStatus.DELETED:
        # Past its 30 days and waiting to be erased, which takes minutes.
        raise forbidden(
            "account_deleted",
            "This account is being erased. Try again in an hour to start a new one.",
        )


async def find_or_create_user(session: AsyncSession, email: str) -> tuple[User, bool]:
    """Returns the user for a *proven* email, creating it if needed (race-safe).

    A deleted account is held for 30 days, and signing in within them restores
    it. After that it is erased and the address is free: a new, empty account,
    like anyone else's. What they don't get a second time is the one-time
    invite bonus, held for 30 more days by ``users.deletion``, which is where
    the swaps were farmable.
    """
    inserted = await session.execute(
        insert(User)
        .values(email=email, status=UserStatus.ACTIVE)
        .on_conflict_do_nothing(index_elements=[User.email])
        .returning(User.id)
    )
    created = inserted.scalar_one_or_none() is not None
    user = (
        await session.execute(select(User).where(User.email == email).with_for_update())
    ).scalar_one()
    # Signing in within 30 days of deleting brings the account back as it was.
    deletion.restore_if_held(session, user)
    ensure_active(user)
    user.last_login_at = datetime.now(UTC)
    return user, created


async def link_identity(
    session: AsyncSession, user: User, provider: AuthProvider, subject: str, email: str
) -> None:
    """Records (or refreshes) the sign-in method on the user."""
    now = datetime.now(UTC)
    await session.execute(
        insert(AuthIdentity)
        .values(user_id=user.id, provider=provider, subject=subject, email=email, last_used_at=now)
        .on_conflict_do_update(
            index_elements=[AuthIdentity.provider, AuthIdentity.subject],
            set_={"last_used_at": now, "email": email},
            where=AuthIdentity.user_id == user.id,
        )
    )
