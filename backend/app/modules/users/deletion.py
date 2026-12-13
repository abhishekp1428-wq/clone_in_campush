"""Deleting an account: held for 30 days, then erased properly.

**Asking to delete** (``request_deletion``) hides the account from everyone at
once and keeps everything the student filled in and did, untouched, for 30
days: status ``deleted``, every session ended (every device signed out, live
connections closed through the outbox). Nobody can find them in Discover,
their likes and Campus posts disappear with them, and their Duos show
"Deleted account" to the other person. Signing in again within the 30 days
(``restore_if_held``) brings the account back exactly as it was.

**After 30 days** the housekeeping job (``erase_held``) erases it once the
photos are out of storage: each of their Duos in a transaction of its own (with
everything in it), then the account with the rest. A Duo is there, shown as a
deleted account, or gone; never half gone, and its other member never waits on
the whole job. If the job stops part way, the next run carries on from there.

- the account, its sign-in methods and every session;
- the profile, photos, likes, passes, matches and their Duos, messages,
  activity answers, Campus posts, notifications, settings, bonus swaps, plan
  grants and the card record (all of it hangs off the account and cascades).

What stays, and why:

- **Payment records**, with the person removed (``user_id`` becomes empty):
  Indian accounting and tax law requires keeping them. They hold Razorpay ids,
  the plan and the amount; no name, email or card.
- **Moderation decisions** about reports, with the person removed: a ban
  must not be undone by deleting and re-joining.
- **A one-way, keyed scramble of the email for 30 days** (``deleted_accounts``)
  from the moment it is erased. It can't be turned back into the address. The
  address itself is never shut out: once erased, it can join again like anyone
  else. The scramble guards one thing, the invite bonus, which pays both sides
  in swaps and was the only part of a new account worth deleting an old one for
  (``engagement.invites``).

Photos are deleted from storage *first*: if that fails, nothing is erased and
the job tries again later, rather than leaving photos behind that no account
points to any more.
"""

from __future__ import annotations

import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta, timezone

from sqlalchemy import delete, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, service_unavailable
from app.core.logging import get_logger
from app.core.security import keyed_hash
from app.db.database import allow_long_statements
from app.db.enums import MediaStatus, UserStatus
from app.db.models import DeletedAccount, Match, MediaAsset, Profile, User, UserSession
from app.infra.outbox import emit
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.media.service import stored_keys
from app.modules.moderation.actions import ACCOUNT_RESTRICTED

#: How long a deleted account is held, hidden, before it is erased.
HELD_FOR = timedelta(days=30)
#: How long after an account is erased the invite bonus stays out of reach on
#: that address. The address itself can join again the same minute.
BONUS_HELD_FOR = timedelta(days=30)
#: Accounts erased per housekeeping run (each deletes its photos first).
ERASE_BATCH = 20
CONFIRMATION = "DELETE"
log = get_logger(__name__)
_INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


def email_hash(secret: str, email: str) -> str:
    return keyed_hash(secret, "deleted-account", email.strip().lower())


async def started_over_recently(
    db: AsyncSession, secret: str, email: str, now: datetime | None = None
) -> datetime | None:
    """When this address deleted an account inside the waiting period, if it did.

    Nothing is refused on the strength of this — the account is already made by
    the time anyone asks. It answers one question: whether this student is on
    their second go round with the same address, which is what decides if the
    invite bonus pays out. Returns the date they can claim one again.
    """
    now = now or datetime.now(UTC)
    deleted_at = await db.scalar(
        select(DeletedAccount.deleted_at).where(
            DeletedAccount.email_hash == email_hash(secret, email)
        )
    )
    if deleted_at is None or now >= deleted_at + BONUS_HELD_FOR:
        return None
    return deleted_at + BONUS_HELD_FOR


def in_india(moment: datetime) -> str:
    """A date a student in Gwalior would recognise as theirs."""
    return f"{moment.astimezone(_INDIA):%d %b %Y}"


async def request_deletion(
    db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> None:
    """Hides the account from everyone and starts its 30 days. Nothing is lost yet."""
    now = now or datetime.now(UTC)
    user = await db.get(User, user_id, with_for_update=True)
    if user is None or user.status is not UserStatus.ACTIVE:
        return
    user.status = UserStatus.DELETED
    user.deleted_at = now
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    # Live connections close on every device once this commits.
    emit(db, ACCOUNT_RESTRICTED, {"userId": str(user_id), "status": "deleted"})
    record_audit(db, "account.deletion_requested", target_type="user", target_id=user_id)
    await db.commit()


def erases_on(user: User) -> datetime | None:
    """When a held account will be erased (``None`` if it isn't held)."""
    return user.deleted_at + HELD_FOR if user.deleted_at is not None else None


def restore_if_held(db: AsyncSession, user: User, now: datetime | None = None) -> bool:
    """Signing in within the 30 days brings the account back as it was. The
    caller commits (with the sign-in)."""
    now = now or datetime.now(UTC)
    if user.status is not UserStatus.DELETED or user.deleted_at is None:
        return False
    if now >= user.deleted_at + HELD_FOR:
        return False  # its time is up: the erase job will take it
    user.status = UserStatus.ACTIVE
    user.deleted_at = None
    record_audit(db, "account.restored", target_type="user", target_id=user.id)
    return True


async def erase_held(
    db: AsyncSession, storage: ObjectStorage, secret: str, now: datetime | None = None
) -> int:
    """Erases accounts whose 30 days have passed (whatever happened to them since:
    a moderator may have banned one in the meantime)."""
    now = now or datetime.now(UTC)
    due = list(
        (
            await db.scalars(
                select(User.id)
                .where(User.deleted_at.is_not(None), User.deleted_at <= now - HELD_FOR)
                .order_by(User.deleted_at)
                .limit(ERASE_BATCH)
            )
        ).all()
    )
    await db.rollback()
    erased = 0
    for user_id in due:
        try:
            await erase_account(db, storage, secret, user_id, now)
        except AppError:
            # Storage or the database said no; this one waits for the next run.
            log.warning("account_erase_postponed", user_id=str(user_id))
            continue
        erased += 1
    return erased


async def erase_duo(db: AsyncSession, duo_id: uuid.UUID) -> None:
    """One Duo and everything in it (it all cascades from the match), committed."""
    await allow_long_statements(db)
    await db.execute(delete(Match).where(Match.id == duo_id))
    await db.commit()


async def erase_account(
    db: AsyncSession,
    storage: ObjectStorage,
    secret: str,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> None:
    now = now or datetime.now(UTC)
    if await db.get(User, user_id) is None:
        return

    assets = list(
        (await db.scalars(select(MediaAsset).where(MediaAsset.owner_id == user_id))).all()
    )
    keys = [key for asset in assets for key in stored_keys(asset) if key]
    duos = list(
        (
            await db.scalars(
                select(Match.id).where(
                    or_(Match.user_low_id == user_id, Match.user_high_id == user_id)
                )
            )
        ).all()
    )
    await db.rollback()  # nothing held open while storage answers
    if keys:
        try:
            await storage.delete(keys)
        except ObjectStorageError as exc:
            raise service_unavailable(
                "deletion_unavailable",
                "We couldn't delete your photos just now, so nothing was deleted. "
                "Try again in a minute.",
            ) from exc

    try:
        for duo_id in duos:
            await erase_duo(db, duo_id)

        # The account last, while nothing else waits on it: until now it stayed
        # whole, so each Duo not yet erased still showed a deleted account.
        await allow_long_statements(db)
        user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
        if user is None:
            return  # erased meanwhile (both API processes run this job)
        await db.execute(
            insert(DeletedAccount)
            .values(email_hash=email_hash(secret, user.email), deleted_at=now)
            .on_conflict_do_update(
                index_elements=[DeletedAccount.email_hash], set_={"deleted_at": now}
            )
        )
        # Scrambles older than the waiting period have done their job.
        await db.execute(
            delete(DeletedAccount).where(DeletedAccount.deleted_at < now - BONUS_HELD_FOR)
        )
        # Only the account's id, which leads nowhere once it's gone, and when.
        record_audit(db, "account.erased", target_type="user", target_id=user_id)
        await db.delete(user)
        await db.commit()
    except (SQLAlchemyError, OSError) as exc:
        # The photos are already out of storage. Left as they were, the account
        # that survived would show broken images until the student tried again;
        # recorded as gone, it shows none, and a retry finishes the rest.
        await db.rollback()
        if assets:
            with suppress(SQLAlchemyError, OSError):
                await db.execute(
                    update(MediaAsset)
                    .where(MediaAsset.owner_id == user_id, MediaAsset.status != MediaStatus.DELETED)
                    .values(status=MediaStatus.DELETED, deleted_at=now, purged_at=now)
                )
                await db.execute(
                    update(Profile).where(Profile.user_id == user_id).values(has_ready_photo=False)
                )
                await db.commit()
        raise service_unavailable(
            "deletion_unavailable",
            "We couldn't finish deleting your account. Try again in a minute.",
        ) from exc
