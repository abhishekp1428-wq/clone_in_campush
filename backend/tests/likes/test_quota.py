"""The like quota: Free 7 a week, Crush+ 25 a week, Crush+ Monthly 100 a month.
Only likes spend it; the server decides; periods roll over on server time."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.rate_limit import Limit
from app.db.models import Like, QuotaPeriod
from app.modules.likes import service
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import make_student
from tests.likes.conftest import grant, like, likeable, liked, quota


async def spend(auth: AuthHarness, count: int) -> list[str]:
    outcomes = []
    for _ in range(count):
        outcomes.append((await liked(auth, await likeable(auth)))["outcome"])
    return outcomes


async def likes_saved(auth: AuthHarness, user_id: uuid.UUID) -> int:
    return int(
        await auth.db.scalar(
            select(func.count()).select_from(Like).where(Like.from_user_id == user_id)
        )
        or 0
    )


async def test_the_plans_are_the_products(auth: AuthHarness) -> None:
    await make_student(auth)
    plans = (await auth.client.get("/v1/plans")).json()["items"]
    assert [(p["id"], p["pricePaise"], p["period"], p["likesPerPeriod"]) for p in plans] == [
        ("free", 0, "week", 5),
        ("crush_weekly", 4900, "week", 15),
        ("crush_plus_monthly", 9900, "month", None),
    ]


async def test_free_is_five_swaps_a_week(auth: AuthHarness) -> None:
    student = await make_student(auth)
    before = await quota(auth)
    assert (before["planId"], before["allowance"], before["remaining"]) == ("free", 5, 5)

    assert await spend(auth, 5) == ["liked"] * 5
    eighth = await likeable(auth)
    refused = await liked(auth, eighth)
    assert refused["outcome"] == "no_likes"
    assert refused["quota"]["remaining"] == 0
    assert refused["matchId"] is None
    assert await likes_saved(auth, student.user_id) == 5  # the sixth wasn't saved

    after = await quota(auth)
    assert (after["used"], after["remaining"]) == (5, 0)
    started = datetime.fromisoformat(after["periodStart"])
    assert datetime.fromisoformat(after["periodEnd"]) - started == timedelta(days=7)


async def test_crush_is_15_a_week(auth: AuthHarness) -> None:
    student = await make_student(auth)
    await grant(auth, (await auth.client.get("/v1/me")).json()["email"], "crush_weekly")
    assert (await quota(auth))["allowance"] == 15
    assert await spend(auth, 15) == ["liked"] * 15
    assert (await liked(auth, await likeable(auth)))["outcome"] == "no_likes"
    assert await likes_saved(auth, student.user_id) == 15


async def test_crush_plus_never_runs_out(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Crush+ has no ceiling: the quota reports null rather than a number, and
    no period is opened at all, so there is nothing to run out of."""
    monkeypatch.setattr(service, "LIKE_LIMIT", Limit("likes", max_hits=1000, window_seconds=60))
    student = await make_student(auth)
    await grant(auth, (await auth.client.get("/v1/me")).json()["email"], "crush_plus_monthly")
    first = await liked(auth, await likeable(auth))
    period = first["quota"]
    assert (period["planId"], period["allowance"], period["remaining"]) == (
        "crush_plus_monthly",
        None,
        None,
    )
    assert await spend(auth, 30) == ["liked"] * 30
    assert await likes_saved(auth, student.user_id) == 31
    assert await auth.db.scalar(select(func.count()).select_from(QuotaPeriod)) == 0


async def test_passing_and_viewing_are_free(auth: AuthHarness) -> None:
    others = [await likeable(auth) for _ in range(3)]
    await make_student(auth)
    await auth.client.get("/v1/discovery/feed")
    await auth.client.get(f"/v1/discovery/profiles/{others[0].public_id}")
    await auth.client.get("/v1/discovery/count")
    for other in others:
        response = await auth.client.post(
            "/v1/discovery/passes", json={"profileId": other.public_id}
        )
        assert response.status_code == 204
    assert (await quota(auth))["remaining"] == 5
    assert await auth.db.scalar(select(func.count()).select_from(QuotaPeriod)) == 0


async def test_likes_refill_when_the_period_ends(auth: AuthHarness) -> None:
    student = await make_student(auth)
    await spend(auth, 5)
    assert (await quota(auth))["remaining"] == 0
    # A week passes (on the server's clock).
    past = datetime.now(UTC) - timedelta(days=7, seconds=1)
    await auth.db.execute(
        update(QuotaPeriod)
        .where(QuotaPeriod.user_id == student.user_id)
        .values(period_start=past, period_end=past + timedelta(days=7))
    )
    await auth.db.commit()
    assert (await quota(auth))["remaining"] == 5
    assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    assert (await quota(auth))["remaining"] == 4
    periods = await auth.db.scalar(
        select(func.count()).select_from(QuotaPeriod).where(QuotaPeriod.user_id == student.user_id)
    )
    assert periods == 2


async def test_a_new_plan_starts_a_new_period(auth: AuthHarness) -> None:
    await make_student(auth)
    await spend(auth, 5)
    assert (await liked(auth, await likeable(auth)))["outcome"] == "no_likes"
    email = (await auth.client.get("/v1/me")).json()["email"]
    await grant(auth, email, "crush_weekly")
    after_grant = await quota(auth)
    assert (after_grant["planId"], after_grant["remaining"]) == ("crush_weekly", 15)
    assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    # The grant ends: back to Free, with a fresh Free period at the next like.
    from app.modules.likes import admin

    await admin.revoke(auth.db, email=email)
    assert (await quota(auth))["planId"] == "free"


async def test_simultaneous_likes_never_overspend(auth: AuthHarness) -> None:
    student = await make_student(auth)
    await spend(auth, 4)  # one swap left
    targets = [await likeable(auth) for _ in range(10)]
    responses = await asyncio.gather(*(like(auth, target) for target in targets))
    outcomes = sorted(response.json()["outcome"] for response in responses)
    assert outcomes == ["liked"] + ["no_likes"] * 9
    assert await likes_saved(auth, student.user_id) == 5
    period = await auth.db.scalar(select(QuotaPeriod).where(QuotaPeriod.user_id == student.user_id))
    assert period is not None
    assert (period.used, period.allowance) == (5, 5)
