"""Deleting an account: the student's right to be erased, done properly.

What goes, in one transaction, once the photos are out of storage:

- the account, its sign-in methods and every session (so every device is
  signed out, and live connections are closed through the outbox);
- the profile, photos, likes, passes, matches and their Duos, messages,
  activity answers, confessions, Campus posts, notifications, settings,
  bonus swaps and plan grants (all of it hangs off the account and cascades).

What stays, and why:

- **Payment records**, with the person removed (``user_id`` becomes empty):
  Indian accounting and tax law requires keeping them. They hold Razorpay ids,
  the plan and the amount; no name, email or card.
- **Moderation decisions** about reports, with the person removed: a ban
  must not be undone by deleting and re-joining.
- **A one-way, keyed scramble of the email for 30 days** (``deleted_accounts``),
  so the same address can't delete and re-join at once to get the Free swaps
  and invite bonuses again. It can't be turned back into the address, and it
  is removed after 30 days.

Photos are deleted from storage *first*: if that fails, nothing is deleted and
the student is asked to try again, rather than leaving photos behind that no
account points to any more.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import forbidden, service_unavailable
from app.core.security import keyed_hash
from app.db.models import DeletedAccount, MediaAsset, User
from app.infra.outbox import emit
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.media.service import stored_keys
from app.modules.moderation.actions import ACCOUNT_RESTRICTED

REJOIN_AFTER = timedelta(days=30)
CONFIRMATION = "DELETE"
_INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


def email_hash(secret: str, email: str) -> str:
    return keyed_hash(secret, "deleted-account", email.strip().lower())


async def check_can_join(
    db: AsyncSession, secret: str, email: str, now: datetime | None = None
) -> None:
    """Refuses a new account for an address whose account was deleted lately."""
    now = now or datetime.now(UTC)
    deleted_at = await db.scalar(
        select(DeletedAccount.deleted_at).where(
            DeletedAccount.email_hash == email_hash(secret, email)
        )
    )
    if deleted_at is not None and now < deleted_at + REJOIN_AFTER:
        rejoin = deleted_at + REJOIN_AFTER
        raise forbidden(
            "recently_deleted",
            f"This email's account was deleted recently. You can join again from "
            f"{rejoin.astimezone(_INDIA):%d %b %Y}.",
        )


async def delete_account(
    db: AsyncSession,
    storage: ObjectStorage,
    secret: str,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> None:
    now = now or datetime.now(UTC)
    user = await db.get(User, user_id, with_for_update=True)
    if user is None:
        return

    assets = list(
        (await db.scalars(select(MediaAsset).where(MediaAsset.owner_id == user_id))).all()
    )
    keys = [key for asset in assets for key in stored_keys(asset) if key]
    if keys:
        try:
            await storage.delete(keys)
        except ObjectStorageError as exc:
            raise service_unavailable(
                "deletion_unavailable",
                "We couldn't delete your photos just now, so nothing was deleted. "
                "Try again in a minute.",
            ) from exc

    # Live connections close on every device once this commits.
    emit(db, ACCOUNT_RESTRICTED, {"userId": str(user_id), "status": "deleted"})
    await db.execute(
        insert(DeletedAccount)
        .values(email_hash=email_hash(secret, user.email), deleted_at=now)
        .on_conflict_do_update(index_elements=[DeletedAccount.email_hash], set_={"deleted_at": now})
    )
    # Scrambles older than the waiting period have done their job.
    await db.execute(delete(DeletedAccount).where(DeletedAccount.deleted_at < now - REJOIN_AFTER))
    # Only the account's id, which leads nowhere once it's gone, and when.
    record_audit(db, "account.deleted", target_type="user", target_id=user_id)
    await db.delete(user)
    await db.commit()
