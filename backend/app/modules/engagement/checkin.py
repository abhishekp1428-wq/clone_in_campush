"""The daily check-in: the app says it was opened, and the server keeps the streak.

Days are India days (the students' own midnight), counted by the server: the
device's clock plays no part, so it can't be wound forward for a streak.

Three days in a row earn ``STREAK_BONUS`` swap, then the count goes on (six days
earn another, and so on), up to ``STREAK_REWARDS_PER_MONTH`` a calendar month.
A missed day starts the count again. Opening the app twice in a day is one day.

The check-in also records ``last_active_at``, which Discover uses to put people
who actually open the app ahead of those who left.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import Limit
from app.db.enums import SwapBonusReason
from app.db.models import SwapBonus, User
from app.modules.engagement.schemas import CheckInOut
from app.modules.likes import bonuses
from app.modules.notifications import service as notifications

# India keeps one offset all year (no daylight saving), so a fixed one is exact
# and needs no time-zone database, which slim containers and Windows lack.
INDIA = timezone(timedelta(hours=5, minutes=30), "IST")
STREAK_LENGTH = 3
STREAK_BONUS = 1
STREAK_REWARDS_PER_MONTH = 4
# The app checks in when it opens and when it comes back; this only bounds abuse.
CHECK_IN_LIMIT = Limit("check_in", max_hits=120, window_seconds=3600)


def india_day(now: datetime) -> date:
    return now.astimezone(INDIA).date()


def _month_start(day: date) -> datetime:
    """The first moment of `day`'s month, India time, as an instant."""
    return datetime.combine(day.replace(day=1), time.min, tzinfo=INDIA).astimezone(UTC)


async def _rewards_this_month(db: AsyncSession, user_id: uuid.UUID, today: date) -> int:
    given = await db.scalar(
        select(func.count())
        .select_from(SwapBonus)
        .where(
            SwapBonus.user_id == user_id,
            SwapBonus.reason == SwapBonusReason.STREAK,
            SwapBonus.created_at >= _month_start(today),
        )
    )
    return int(given or 0)


async def check_in(db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> CheckInOut:
    now = now or datetime.now(UTC)
    today = india_day(now)
    # The same lock as a like takes: two check-ins at once count one day.
    user = await db.get(User, user_id, with_for_update={"key_share": True})
    if user is None:
        raise RuntimeError("no such user")
    user.last_active_at = now
    rewarded = False
    if user.streak_day != today:
        continued = user.streak_day == today - timedelta(days=1)
        user.streak_days = user.streak_days + 1 if continued else 1
        user.streak_day = today
        if user.streak_days % STREAK_LENGTH == 0 and (
            await _rewards_this_month(db, user_id, today) < STREAK_REWARDS_PER_MONTH
        ):
            rewarded = await bonuses.grant(
                db,
                user_id,
                SwapBonusReason.STREAK,
                STREAK_BONUS,
                ref=today.isoformat(),
                at=now,
            )
            if rewarded:
                await notifications.bonus(
                    db,
                    user_id,
                    STREAK_BONUS,
                    f"You opened Campus Crush {STREAK_LENGTH} days in a row.",
                    ref=f"streak:{today.isoformat()}",
                )
    left = STREAK_REWARDS_PER_MONTH - await _rewards_this_month(db, user_id, today)
    streak = user.streak_days
    await db.commit()
    return CheckInOut(
        streak_days=streak,
        rewarded=rewarded,
        days_to_reward=STREAK_LENGTH - streak % STREAK_LENGTH,
        rewards_left_this_month=max(0, left),
    )
