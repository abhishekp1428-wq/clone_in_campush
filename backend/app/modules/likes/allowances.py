"""What a plan lets a student do besides swiping, and how it is counted.

Swaps have their own path (``service.py``): they are the oldest allowance and
carry a frozen ceiling on the period row. These two are simpler.

- **Messages** — how many a student may send across all their Duos in a period.
  Free gets one, so a conversation opens and then asks for a plan to continue.
- **Feature uses** — one per go at the things that aren't free to everyone:
  starting a Duo activity, or inviting someone into a room.

Campus is open to everyone on every tier and is never counted
here: they are what makes the app worth opening without paying.

Both are counted on the same period row as swaps, because they refill on the
same clock. Unlike swaps the ceiling is read from the plan at spend time, so a
student who upgrades mid-week can use the new allowance immediately instead of
waiting for the period to roll.

A plan with NULL for an allowance has no ceiling: nothing is counted and no
period is opened.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import Plan, QuotaPeriod
from app.modules.likes.service import _open_period, effective_plan, quota_window, swap_allowance

Allowance = Literal["message", "feature_use"]

_COLUMN = {
    "message": QuotaPeriod.messages_used,
    "feature_use": QuotaPeriod.feature_uses_used,
}
_LIMIT = {
    "message": "message_allowance",
    "feature_use": "feature_use_allowance",
}
# What the student is told, and what the app shows a paywall for. The second
# line is written from the plans on sale, not kept here: a fixed sentence went
# on promising "Crush gives you 10 a week" after Crush stopped counting (B6).
_REFUSAL = {
    "message": ("message_limit_reached", "You've used your messages for now."),
    "feature_use": ("feature_limit_reached", "You've used your go at this for now."),
}
_AFTERWORD = {"message": "", "feature_use": " Campus stays open either way."}


def _every(plan: Plan) -> str:
    days = quota_window(plan).days
    return {1: "a day", 7: "a week", 30: "a month"}.get(days, f"every {days} days")


def _offer(plans: list[Plan], kind: Allowance) -> str:
    """What each paid plan gives of ``kind``, as one sentence."""
    if not plans:
        return "A paid plan gives you more."
    unlimited = [plan.name for plan in plans if getattr(plan, _LIMIT[kind]) is None]
    counted = [
        f"{plan.name} gives you {getattr(plan, _LIMIT[kind])} {_every(plan)}"
        for plan in plans
        if getattr(plan, _LIMIT[kind]) is not None
    ]
    if not counted:
        verb = "has" if len(unlimited) == 1 else "have"
        return f"{' and '.join(unlimited)} {verb} no limit."
    if unlimited:
        verb = "has" if len(unlimited) == 1 else "have"
        return f"{', '.join(counted)}, and {' and '.join(unlimited)} {verb} no limit."
    return f"{', and '.join(counted)}."


async def limit_reached(db: AsyncSession, kind: Allowance) -> AppError:
    """402: the request was understood and refused only because of the plan, so
    the app knows to offer the upgrade rather than show an error."""
    code, title = _REFUSAL[kind]
    paid = list(
        (
            await db.scalars(
                select(Plan)
                .where(Plan.is_active.is_(True), Plan.is_default.is_(False), Plan.price_paise > 0)
                .order_by(Plan.price_paise)
            )
        ).all()
    )
    return AppError(402, code, title, _offer(paid, kind) + _AFTERWORD[kind])


async def allowance_of(plan: Plan, kind: Allowance) -> int | None:
    value: int | None = getattr(plan, _LIMIT[kind])
    return value


async def _period_for_spend(
    db: AsyncSession, user_id: uuid.UUID, plan: Plan, now: datetime
) -> QuotaPeriod:
    """The period this spend counts against, opening one if needed."""
    period = await _open_period(db, user_id, now)
    if period is not None and period.plan_id == plan.id:
        return period
    if period is not None:  # the plan changed: that period ends now
        period.period_end = max(now, period.period_start + timedelta(microseconds=1))
    fresh = QuotaPeriod(
        user_id=user_id,
        plan_id=plan.id,
        period_start=now,
        period_end=now + quota_window(plan),
        # The swap ceiling is frozen here as usual, by the same rule as a like's
        # period: on Free, whatever its one-off allowance has left.
        allowance=await swap_allowance(db, user_id, plan) or 0,
        used=0,
    )
    db.add(fresh)
    await db.flush()
    return fresh


async def spend(
    db: AsyncSession, user_id: uuid.UUID, kind: Allowance, now: datetime | None = None
) -> None:
    """Takes one from the allowance, or raises 402 when there is none left.

    The caller must already hold the student's row lock, as the like path does:
    two requests at once would otherwise both read the same count.
    """
    now = now or datetime.now(UTC)
    plan = await effective_plan(db, user_id, now)
    ceiling = await allowance_of(plan, kind)
    if ceiling is None:  # no ceiling: nothing to count
        return
    period = await _period_for_spend(db, user_id, plan, now)
    column = _COLUMN[kind]
    spent = (
        await db.execute(
            update(QuotaPeriod)
            .where(QuotaPeriod.id == period.id, column < ceiling)
            .values({column: column + 1})
            .returning(column)
        )
    ).first()
    if spent is None:
        raise await limit_reached(db, kind)
    setattr(period, column.key, int(spent[0]))


async def remaining(
    db: AsyncSession, user_id: uuid.UUID, kind: Allowance, now: datetime | None = None
) -> int | None:
    """How many are left, or None when the plan has no ceiling."""
    now = now or datetime.now(UTC)
    plan = await effective_plan(db, user_id, now)
    ceiling = await allowance_of(plan, kind)
    if ceiling is None:
        return None
    period = await _open_period(db, user_id, now)
    if period is None or period.plan_id != plan.id:
        return ceiling
    used: int = getattr(period, _COLUMN[kind].key)
    return max(0, ceiling - used)
