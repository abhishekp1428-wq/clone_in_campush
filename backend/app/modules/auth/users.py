"""User lookup and creation during sign-in."""

from __future__ import annotations

from datetime import UTC, datetime

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import FieldCipher
from app.core.errors import forbidden, unprocessable
from app.db.enums import AuthProvider, UserStatus
from app.db.models import AuthIdentity, User

#: Binds a stored number to the account it belongs to.
PHONE_PURPOSE = "user-phone"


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
        raise forbidden("account_deleted", "This account was deleted.")


async def find_or_create_user(
    session: AsyncSession, email: str, *, secret: str
) -> tuple[User, bool]:
    """Returns the user for a *proven* email, creating it if needed (race-safe).

    An address whose account was deleted in the last 30 days can't make a new
    one yet (``users.deletion``): an existing account is simply found.
    """
    existing = await session.scalar(select(User.id).where(User.email == email))
    if existing is None:
        from app.modules.users.deletion import check_can_join

        await check_can_join(session, secret, email)
    inserted = await session.execute(
        insert(User)
        .values(email=email, status=UserStatus.ACTIVE)
        .on_conflict_do_nothing(index_elements=[User.email])
        .returning(User.id)
    )
    created = inserted.scalar_one_or_none() is not None
    user = (await session.execute(select(User).where(User.email == email))).scalar_one()
    ensure_active(user)
    user.last_login_at = datetime.now(UTC)
    return user, created


async def set_phone_if_absent(user: User, phone: str, cipher: FieldCipher) -> None:
    """Keeps the number a student offered when they joined.

    Only ever written on an account that has none, so a second sign-in cannot
    quietly replace it, and signing in with someone else's address could never
    overwrite theirs.
    """
    if user.phone is not None:
        return
    user.phone = cipher.encrypt(phone, purpose=PHONE_PURPOSE, owner=str(user.id))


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
