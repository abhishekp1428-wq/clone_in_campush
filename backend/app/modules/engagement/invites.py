"""Inviting friends: a code each, and swaps for both sides.

- Every student has a short code (made the first time they ask for it).
- A new student enters a friend's code within ``REDEEM_WINDOW`` of joining,
  once they have finished signing up (live check and profile): they get
  ``JOIN_BONUS`` swaps, and so does the friend, for up to ``INVITES_PER_MONTH``
  friends a month. Past that the new student still gets theirs.
- The new student's first purchase after joining pays both sides again,
  ``PURCHASE_BONUS`` by plan: more to the friend who brought the sale.

Everyone can invite, on any plan. Every amount pays out once per person and
reason (``bonuses.grant``), however often a request is repeated or retried.
"""

from __future__ import annotations

import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, conflict, not_found, unprocessable
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import SwapBonusReason, UserStatus
from app.db.models import Profile, SwapBonus, User
from app.modules.engagement.schemas import InviteOut, RedeemOut
from app.modules.likes import bonuses
from app.modules.notifications import service as notifications
from app.modules.users.deletion import in_india, started_over_recently

# Letters and digits that can't be misread for each other (no 0/O, 1/I/L).
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
REDEEM_WINDOW = timedelta(days=14)
INVITES_PER_MONTH = 10
JOIN_BONUS = 3
# A friend's first purchase: (to the friend who invited them, to the new student).
PURCHASE_BONUS: dict[str, tuple[int, int]] = {
    "crush_weekly": (5, 2),
    "crush_plus_monthly": (10, 5),
}
# Guessing codes: ten tries an hour per student is plenty for a typo or two.
REDEEM_LIMIT = Limit("invite_redeem", max_hits=10, window_seconds=3600)
_MONTH = timedelta(days=30)
_CLEAN = re.compile(r"[\s-]+")


def _new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def normalise(raw: str) -> str:
    """What a student types, as stored: no spaces or dashes, upper case."""
    return _CLEAN.sub("", raw).upper()


def code_not_found() -> AppError:
    return not_found(
        "invite_code_not_found", "That code doesn't match anyone. Check it and try again."
    )


async def code_for(db: AsyncSession, user_id: uuid.UUID) -> str:
    """The student's code, made (and kept) the first time it's asked for."""
    user = await db.get(User, user_id)
    if user is None:
        raise RuntimeError("no such user")
    if user.invite_code:
        return user.invite_code
    for _ in range(8):  # 31^6 codes: a clash is rare, and two in a row rarer still
        candidate = _new_code()
        try:
            async with db.begin_nested():
                user.invite_code = candidate
                await db.flush()
        except IntegrityError:
            user.invite_code = None
            continue
        await db.commit()
        return candidate
    raise RuntimeError("couldn't find a free invite code")


async def _earned(db: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    """(friends who joined with the code, swaps the code has earned)."""
    friends = await db.scalar(
        select(func.count()).select_from(User).where(User.invited_by_id == user_id)
    )
    earned = await db.scalar(
        select(func.coalesce(func.sum(SwapBonus.amount), 0)).where(
            SwapBonus.user_id == user_id,
            SwapBonus.reason.in_(
                [SwapBonusReason.INVITED_A_FRIEND, SwapBonusReason.FRIEND_FIRST_PURCHASE]
            ),
        )
    )
    return int(friends or 0), int(earned or 0)


async def summary(db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> InviteOut:
    now = now or datetime.now(UTC)
    code = await code_for(db, user_id)
    user = await db.get(User, user_id)
    assert user is not None  # code_for found them
    friends, earned = await _earned(db, user_id)
    window_ends = user.created_at + REDEEM_WINDOW
    can_redeem = user.invited_by_id is None and now < window_ends
    return InviteOut(
        code=code,
        friends_joined=friends,
        swaps_earned=earned,
        redeem_until=window_ends if can_redeem else None,
        join_bonus=JOIN_BONUS,
        crush_bonus=PURCHASE_BONUS["crush_weekly"][0],
        crush_plus_bonus=PURCHASE_BONUS["crush_plus_monthly"][0],
        monthly_limit=INVITES_PER_MONTH,
    )


async def redeem(
    db: AsyncSession,
    limiter: RateLimiter,
    user_id: uuid.UUID,
    raw_code: str,
    *,
    secret: str,
    now: datetime | None = None,
) -> RedeemOut:
    """The new student enters a friend's code. Rewards land in the same commit."""
    now = now or datetime.now(UTC)
    # Every attempt counts, right or wrong: a code is short enough to guess at.
    await limiter.hit(REDEEM_LIMIT, str(user_id))
    user = await db.get(User, user_id, with_for_update={"key_share": True})
    if user is None:
        raise RuntimeError("no such user")
    if user.invited_by_id is not None:
        raise conflict("already_invited", "You've already used a friend's code.")
    if now >= user.created_at + REDEEM_WINDOW:
        raise unprocessable(
            "invite_window_closed", "Friends' codes are for the first two weeks after joining."
        )
    finished = await db.scalar(
        select(Profile.onboarding_completed_at).where(Profile.user_id == user_id)
    )
    if user.human_verified_at is None or user.id_verified_at is None or finished is None:
        raise unprocessable("finish_signup_first", "Finish setting up your profile first.")
    # This pays both sides in swaps, so it is the one thing worth deleting an
    # account for: delete, sign up again on the same address, redeem a friend's
    # code, repeat. Coming back is free; collecting the bonus twice inside a
    # month is not.
    again_from = await started_over_recently(db, secret, user.email, now)
    if again_from is not None:
        raise unprocessable(
            "invite_bonus_held",
            "A friend's code can't be used on this account yet.",
            detail=(
                "The earlier account on this email was deleted. Codes count "
                f"again from {in_india(again_from)}."
            ),
        )

    code = normalise(raw_code)
    if len(code) != CODE_LENGTH or any(char not in ALPHABET for char in code):
        raise code_not_found()
    inviter = await db.scalar(select(User).where(User.invite_code == code))
    if inviter is None or inviter.status is not UserStatus.ACTIVE or inviter.deleted_at is not None:
        raise code_not_found()
    if inviter.id == user_id:
        raise unprocessable("own_invite_code", "That's your own code. Share it with a friend.")
    if inviter.invited_by_id == user_id:
        # They joined with this student's code: the two can't pay each other twice.
        raise unprocessable("invited_each_other", "You invited them, so their code can't count.")

    user.invited_by_id = inviter.id
    user.invited_at = now
    await bonuses.grant(
        db,
        user_id,
        SwapBonusReason.JOINED_BY_INVITE,
        JOIN_BONUS,
        source_user_id=inviter.id,
        ref=str(inviter.id),
    )
    this_month = await db.scalar(
        select(func.count())
        .select_from(SwapBonus)
        .where(
            SwapBonus.user_id == inviter.id,
            SwapBonus.reason == SwapBonusReason.INVITED_A_FRIEND,
            SwapBonus.created_at > now - _MONTH,
        )
    )
    if int(this_month or 0) < INVITES_PER_MONTH and await bonuses.grant(
        db,
        inviter.id,
        SwapBonusReason.INVITED_A_FRIEND,
        JOIN_BONUS,
        source_user_id=user_id,
        ref=str(user_id),
    ):
        await notifications.bonus(
            db,
            inviter.id,
            JOIN_BONUS,
            "A friend joined with your invite code.",
            ref=f"invite:{user_id}",
        )
    await db.commit()
    return RedeemOut(bonus=JOIN_BONUS)


async def reward_first_purchase(db: AsyncSession, buyer_id: uuid.UUID, plan_id: str) -> None:
    """The buyer's first purchase since joining with a code pays both sides.

    Runs in the payment's own transaction, so the swaps land with the plan or
    not at all. The ledger makes it once per buyer, whichever plan came first.
    """
    amounts = PURCHASE_BONUS.get(plan_id)
    buyer = await db.get(User, buyer_id)
    if amounts is None or buyer is None or buyer.invited_by_id is None:
        return
    inviter_id = buyer.invited_by_id
    to_inviter, to_buyer = amounts
    first = await bonuses.grant(
        db,
        buyer_id,
        SwapBonusReason.FIRST_PURCHASE_BY_INVITE,
        to_buyer,
        source_user_id=inviter_id,
        ref=str(inviter_id),
    )
    if not first:
        return
    await notifications.bonus(
        db,
        buyer_id,
        to_buyer,
        "A thank-you for joining with a friend's code.",
        ref="first-purchase",
    )
    inviter = await db.get(User, inviter_id)
    if inviter is None or inviter.status is not UserStatus.ACTIVE or inviter.deleted_at is not None:
        return
    if await bonuses.grant(
        db,
        inviter_id,
        SwapBonusReason.FRIEND_FIRST_PURCHASE,
        to_inviter,
        source_user_id=buyer_id,
        ref=str(buyer_id),
    ):
        await notifications.bonus(
            db,
            inviter_id,
            to_inviter,
            "A friend you invited picked a plan.",
            ref=f"purchase:{buyer_id}",
        )


async def take_back_purchase_bonus(db: AsyncSession, buyer_id: uuid.UUID) -> int:
    """Undoes ``reward_first_purchase`` when the purchase it paid for is refunded.

    Both sides lose the swaps (as many as they still hold) and the ledger rows
    go, so a real first purchase later is thanked as one. Returns the swaps
    taken back. The caller commits, with the refund.
    """
    granted = (
        await db.execute(
            delete(SwapBonus)
            .where(
                or_(
                    and_(
                        SwapBonus.user_id == buyer_id,
                        SwapBonus.reason == SwapBonusReason.FIRST_PURCHASE_BY_INVITE,
                    ),
                    and_(
                        SwapBonus.source_user_id == buyer_id,
                        SwapBonus.reason == SwapBonusReason.FRIEND_FIRST_PURCHASE,
                    ),
                )
            )
            .returning(SwapBonus.user_id, SwapBonus.amount)
        )
    ).all()
    for user_id, amount in sorted(granted):
        await db.execute(
            update(User)
            .where(User.id == user_id)
            .values(bonus_swaps=func.greatest(User.bonus_swaps - amount, 0))
        )
    return sum(amount for _user, amount in granted)
