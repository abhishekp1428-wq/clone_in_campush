"""The daily check-in: the streak, its bonus swap, and when a student was last active.

Days are India days, counted by the server. The tests move the server's clock
by passing ``now`` rather than waiting.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.db.enums import NotificationKind
from app.db.models import Notification, User
from app.modules.engagement import checkin
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import make_student
from tests.engagement.conftest import bonus_of

# Noon in India on 1 December 2026, as an instant: far from either midnight.
NOON = datetime(2026, 12, 1, 6, 30, tzinfo=UTC)


async def _day(auth: AuthHarness, user_id: object, day: int, hours: float = 0) -> dict[str, object]:
    out = await checkin.check_in(auth.db, user_id, NOON + timedelta(days=day, hours=hours))  # type: ignore[arg-type]
    return out.model_dump()


async def test_the_app_checks_in(auth: AuthHarness) -> None:
    student = await make_student(auth)
    response = await auth.client.post("/v1/me/check-in")
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["streakDays"], body["rewarded"], body["daysToReward"]) == (1, False, 2)
    # Opening it again the same day is still one day.
    again = (await auth.client.post("/v1/me/check-in")).json()
    assert again["streakDays"] == 1
    user = await auth.db.scalar(
        select(User).where(User.id == student.user_id).execution_options(populate_existing=True)
    )
    assert user is not None
    assert user.last_active_at is not None


async def test_three_days_in_a_row_earn_a_swap(auth: AuthHarness) -> None:
    student = await make_student(auth)
    assert (await _day(auth, student.user_id, 0))["rewarded"] is False
    assert (await _day(auth, student.user_id, 1))["rewarded"] is False
    third = await _day(auth, student.user_id, 2)
    assert (third["streak_days"], third["rewarded"]) == (3, True)
    assert await bonus_of(auth) == 1
    told = await auth.db.scalar(
        select(Notification).where(
            Notification.user_id == student.user_id, Notification.kind == NotificationKind.BONUS
        )
    )
    assert told is not None
    assert told.title == "+1 bonus swap"
    # The same day again pays nothing more.
    assert (await _day(auth, student.user_id, 2, hours=5))["rewarded"] is False
    assert await bonus_of(auth) == 1


async def test_a_missed_day_starts_again(auth: AuthHarness) -> None:
    student = await make_student(auth)
    await _day(auth, student.user_id, 0)
    await _day(auth, student.user_id, 1)
    after_gap = await _day(auth, student.user_id, 3)
    assert (after_gap["streak_days"], after_gap["rewarded"]) == (1, False)
    assert await bonus_of(auth) == 0


async def test_four_streak_swaps_a_month_at_most(auth: AuthHarness) -> None:
    student = await make_student(auth)
    rewarded = [(await _day(auth, student.user_id, day))["rewarded"] for day in range(15)]
    # Days 3, 6, 9 and 12 pay; day 15 would be the fifth this month.
    assert [day + 1 for day, paid in enumerate(rewarded) if paid] == [3, 6, 9, 12]
    assert await bonus_of(auth) == 4
    last = await _day(auth, student.user_id, 15)
    assert last["rewards_left_this_month"] == 0


async def test_a_day_is_an_india_day(auth: AuthHarness) -> None:
    """Midnight in India is 18:30 UTC: either side of it are two days."""
    student = await make_student(auth)
    before = datetime(2026, 12, 1, 18, 20, tzinfo=UTC)
    after = datetime(2026, 12, 1, 18, 40, tzinfo=UTC)
    await checkin.check_in(auth.db, student.user_id, before)
    second = await checkin.check_in(auth.db, student.user_id, after)
    assert second.streak_days == 2


async def test_checking_in_needs_a_student(auth: AuthHarness) -> None:
    assert (await auth.client.post("/v1/me/check-in")).status_code == 401
