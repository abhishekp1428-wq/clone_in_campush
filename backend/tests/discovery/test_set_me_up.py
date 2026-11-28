"""Set me up: one pick per student per plan period, made and kept by the server.

The pick is the deck's own candidate (visible, not decided on) who fits the
asker's Show me and whose Show me fits the asker, never someone picked for them
before, ranked by what the two share with the boosts off. It is stored, so
asking again in the same period returns the same person and the same numbers.

Time is frozen through ``pick._now`` (calendar periods in India time), and
plans are given as entitlement rows around the frozen clock.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.db.enums import EntitlementSource, MediaStatus, UserStatus
from app.db.models import (
    Block,
    College,
    CollegeMembership,
    Entitlement,
    Like,
    MediaAsset,
    Notification,
    Plan,
    Profile,
    ProfilePhoto,
    ProfilePrompt,
    QuotaPeriod,
    SetMeUpPick,
    User,
    UserSettings,
)
from app.modules.discovery import pick
from app.modules.discovery.service import _sql_score, viewer_for
from app.modules.likes import service as likes_service
from tests.auth.conftest import AuthHarness
from tests.db.factories import make_college
from tests.discovery.conftest import (
    OTHER_COLLEGE_DOMAIN,
    Student,
    act_as,
    feed_ids,
    like_directly,
    make_student,
    set_preferences,
)
from tests.likes.conftest import Target, like, likeable, liked, quota

pytestmark = pytest.mark.integration

# 10:00 on a Monday in India (04:30 UTC).
MONDAY = datetime(2027, 3, 1, 4, 30, tzinfo=UTC)
DAY = timedelta(days=1)
WEEK = timedelta(days=7)
# Midnight on that Monday, India time.
WEEK_START = datetime(2027, 2, 28, 18, 30, tzinfo=UTC)

NOTHING_IN_COMMON: dict[str, Any] = {
    "interests": ["Gaming", "Art", "Fashion"],
    "vibes": ["Social"],
    "campusRhythm": ["Hostel chill"],
    "firstHangout": ["Food hunt"],
    "intention": "casual_dating",
    "program": "Civil",
}


@dataclass
class Clock:
    now: datetime


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    frozen = Clock(MONDAY)
    monkeypatch.setattr(pick, "_now", lambda: frozen.now)
    monkeypatch.setattr(likes_service, "_now", lambda: frozen.now)
    return frozen


async def asker(auth: AuthHarness, **answers: Any) -> Student:
    """A student whose profile is complete enough to ask: three photos, a bio of
    a few lines and two prompts (the onboarding defaults)."""
    return await make_student(auth, photos=3, **answers)


async def get_pick(auth: AuthHarness) -> dict[str, Any]:
    response = await auth.client.get("/v1/discovery/pick")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def post_pick(auth: AuthHarness, key: str | None = None) -> httpx.Response:
    return await auth.client.post(
        "/v1/discovery/pick", headers={"Idempotency-Key": key or uuid.uuid4().hex}
    )


async def made(auth: AuthHarness, key: str | None = None) -> dict[str, Any]:
    response = await post_pick(auth, key)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def picked_id(body: dict[str, Any]) -> str:
    assert body["pick"] is not None, body
    value: str = body["pick"]["card"]["profile"]["id"]
    return value


async def rows(auth: AuthHarness, student: Student) -> list[SetMeUpPick]:
    auth.db.expire_all()
    found = await auth.db.scalars(
        select(SetMeUpPick)
        .where(SetMeUpPick.user_id == student.user_id)
        .order_by(SetMeUpPick.created_at)
    )
    return list(found.all())


async def user_of(auth: AuthHarness, public_id: str) -> uuid.UUID:
    user_id = await auth.db.scalar(
        select(Profile.user_id).where(Profile.public_id == uuid.UUID(public_id))
    )
    assert user_id is not None
    return user_id


async def on_plan(
    auth: AuthHarness, student: Student, plan_id: str, start: datetime, end: datetime
) -> None:
    auth.db.add(
        Entitlement(
            user_id=student.user_id,
            plan_id=plan_id,
            source=EntitlementSource.ADMIN_GRANT,
            valid_from=start,
            valid_until=end,
        )
    )
    await auth.db.commit()


async def candidates(auth: AuthHarness, how_many: int) -> list[Target]:
    return [await likeable(auth) for _ in range(how_many)]


# --- who may ask --------------------------------------------------------------------------------


async def test_incomplete_asker_is_told_what_is_missing(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 3)
    student = await make_student(auth, photos=2)
    await auth.db.execute(
        update(Profile).where(Profile.user_id == student.user_id).values(bio="Hi there.")
    )
    first_prompt = await auth.db.scalar(
        select(ProfilePrompt)
        .where(ProfilePrompt.user_id == student.user_id)
        .order_by(ProfilePrompt.position.desc())
        .limit(1)
    )
    assert first_prompt is not None
    await auth.db.delete(first_prompt)
    await auth.db.commit()
    act_as(auth, student)

    state = await get_pick(auth)
    assert state["status"] == "incomplete"
    assert state["missing"] == ["photos", "bio", "prompts"]
    assert state["pick"] is None

    response = await post_pick(auth)
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "profile_incomplete"
    assert await rows(auth, student) == []


async def test_complete_asker_is_ready(auth: AuthHarness, clock: Clock) -> None:
    student = await asker(auth)
    state = await get_pick(auth)
    assert state["status"] == "ready"
    assert state["missing"] == []
    assert state["pick"] is None
    # The next period starts next Monday at midnight, India time.
    assert datetime.fromisoformat(state["nextAt"]) == WEEK_START + WEEK
    assert await rows(auth, student) == []


# --- who is picked ------------------------------------------------------------------------------


async def test_pick_is_the_best_shared_match_both_ways(auth: AuthHarness, clock: Clock) -> None:
    # Shares everything but one vibe with the asker.
    best = await make_student(auth, vibes=["Social"])
    # Shares nothing.
    unlike = await make_student(auth, **NOTHING_IN_COMMON)
    # Shares everything, but their Show me leaves the asker (a woman) out.
    excluded = await make_student(auth)
    assert (await set_preferences(auth, genderPref="men")).status_code == 200

    student = await asker(auth)
    # A filter on the asker that only the unlike one passes: filters don't apply.
    response = await set_preferences(auth, genderPref="everyone", filters={"programs": ["Civil"]})
    assert response.status_code == 200, response.text
    assert await feed_ids(auth) == [unlike.public_id]

    body = await made(auth)
    assert body["status"] == "used"
    assert picked_id(body) == best.public_id
    assert picked_id(body) != excluded.public_id
    # The deck's own reasons come with the card, and never a number for them.
    kinds = [signal["kind"] for signal in body["pick"]["card"]["signals"]]
    assert "interests" in kinds
    assert "score" not in str(body).lower()
    stored = await rows(auth, student)
    assert [row.picked_user_id for row in stored] == [best.user_id]


async def test_pick_is_stored_and_returned_again(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 3)
    student = await asker(auth)

    key = uuid.uuid4().hex
    first = await made(auth, key)
    assert first["status"] == "used"
    assert first["pick"]["counts"] == [3, None, None]
    assert first["pick"]["cost"] == "free"
    assert first["pick"]["liked"] is False
    # The same key is the same answer, word for word.
    assert await made(auth, key) == first
    # A new tap, and a fresh look, return the same person and the same numbers.
    again = await made(auth)
    state = await get_pick(auth)
    for body in (again, state):
        assert body["status"] == "used"
        assert picked_id(body) == picked_id(first)
        assert body["pick"]["counts"] == first["pick"]["counts"]
    assert len(await rows(auth, student)) == 1


async def test_pick_needs_an_idempotency_key(auth: AuthHarness, clock: Clock) -> None:
    await asker(auth)
    response = await auth.client.post("/v1/discovery/pick")
    assert response.status_code == 400, response.text
    assert response.json()["code"] == "idempotency_key_required"


async def test_concurrent_posts_make_one_pick(
    auth: AuthHarness, db_engine: AsyncEngine, clock: Clock
) -> None:
    await candidates(auth, 3)
    student = await asker(auth)
    college = await auth.db.scalar(select(College).where(College.slug == "test-college"))
    assert college is not None
    urls = auth.app.state.media_urls
    sessions = async_sessionmaker(db_engine, expire_on_commit=False)

    async def tap(key: str) -> Any:
        async with sessions() as db:
            viewer = await viewer_for(db, student.user_id, college)
            return await pick.make(db, urls, viewer, MONDAY, idempotency_key=key)

    one, two = await asyncio.gather(tap(uuid.uuid4().hex), tap(uuid.uuid4().hex))
    assert one.pick is not None
    assert two.pick is not None
    assert one.pick.card.profile.id == two.pick.card.profile.id
    assert one.pick.counts == two.pick.counts
    assert len(await rows(auth, student)) == 1


# --- periods and plans --------------------------------------------------------------------------


async def test_week_on_free_and_crush_day_on_crush_plus(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 3)
    student = await asker(auth)

    monday = picked_id(await made(auth))
    clock.now = MONDAY + DAY  # Tuesday
    tuesday = await made(auth)
    assert tuesday["status"] == "used"
    assert picked_id(tuesday) == monday
    assert datetime.fromisoformat(tuesday["nextAt"]) == WEEK_START + WEEK

    clock.now = MONDAY + WEEK  # next Monday
    assert (await get_pick(auth))["status"] == "ready"
    next_monday = picked_id(await made(auth))
    assert next_monday != monday

    # Crush+ sets you up every day.
    await on_plan(auth, student, "crush_plus_monthly", MONDAY + WEEK, MONDAY + 5 * WEEK)
    clock.now = MONDAY + WEEK + DAY
    state = await get_pick(auth)
    assert state["status"] == "ready"
    assert datetime.fromisoformat(state["nextAt"]) == WEEK_START + WEEK + 2 * DAY
    crush_plus = await made(auth)
    assert picked_id(crush_plus) not in (monday, next_monday)
    assert crush_plus["pick"]["cost"] == "swap"
    assert datetime.fromisoformat(crush_plus["nextAt"]) == WEEK_START + WEEK + 2 * DAY
    assert len(await rows(auth, student)) == 3


async def test_crush_is_weekly(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 3)
    student = await asker(auth)
    await on_plan(auth, student, "crush_weekly", MONDAY - DAY, MONDAY + 3 * WEEK)
    first = await made(auth)
    assert first["pick"]["cost"] == "swap"
    clock.now = MONDAY + 3 * DAY
    later = await made(auth)
    assert picked_id(later) == picked_id(first)
    assert datetime.fromisoformat(later["nextAt"]) == WEEK_START + WEEK


async def test_upgrade_gives_todays_pick_and_downgrade_gives_none(
    auth: AuthHarness, clock: Clock
) -> None:
    await candidates(auth, 4)
    student = await asker(auth)
    monday = picked_id(await made(auth))

    # Crush+ from Wednesday to Friday evening.
    wednesday = MONDAY + 2 * DAY
    friday = MONDAY + 4 * DAY
    await on_plan(
        auth,
        student,
        "crush_plus_monthly",
        wednesday - timedelta(hours=1),
        friday + 8 * timedelta(hours=1),
    )
    clock.now = wednesday
    assert (await get_pick(auth))["status"] == "ready"
    on_wednesday = picked_id(await made(auth))
    assert on_wednesday != monday

    clock.now = friday
    on_friday = picked_id(await made(auth))
    assert on_friday not in (monday, on_wednesday)

    # The plan has ended: back on Free, inside the same week.
    clock.now = friday + DAY
    state = await get_pick(auth)
    assert state["status"] == "used"
    assert picked_id(state) == on_friday
    assert datetime.fromisoformat(state["nextAt"]) == WEEK_START + WEEK
    again = await made(auth)
    assert picked_id(again) == on_friday
    assert len(await rows(auth, student)) == 3


# --- when a pick stops being valid -------------------------------------------------------------


async def test_void_when_the_other_person_blocks(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 5)
    student = await asker(auth)

    async def picked_then(spoil: Any) -> None:
        other = await user_of(auth, picked_id(await made(auth)))
        await spoil(other)
        await auth.db.commit()
        state = await get_pick(auth)
        assert state["status"] == "ready", state
        assert state["pick"] is None
        (row,) = [r for r in await rows(auth, student) if r.picked_user_id == other]
        assert row.void_at is not None

    async def blocks(other: uuid.UUID) -> None:
        auth.db.add(Block(blocker_id=other, blocked_id=student.user_id))

    def status(value: UserStatus) -> Any:
        async def spoil(other: uuid.UUID) -> None:
            await auth.db.execute(update(User).where(User.id == other).values(status=value))

        return spoil

    async def incognito(other: uuid.UUID) -> None:
        auth.db.add(UserSettings(user_id=other, incognito=True))

    for spoil in (blocks, status(UserStatus.BANNED), status(UserStatus.DELETED), incognito):
        await picked_then(spoil)
    # Each void pick left the allowance unspent.
    assert (await made(auth))["status"] == "used"
    stored = await rows(auth, student)
    assert len(stored) == 5
    assert sorted(row.void_at is None for row in stored) == [False, False, False, False, True]


async def test_void_when_the_other_person_drops_out_of_the_deck(
    auth: AuthHarness, clock: Clock
) -> None:
    """Whatever takes them out of the deck voids the pick too: no photo left to
    show, verification gone, no longer on the campus."""
    await candidates(auth, 4)
    student = await asker(auth)
    college, _domain = await make_college(auth.db, OTHER_COLLEGE_DOMAIN, slug="elsewhere")
    elsewhere = college.id

    async def no_photo(other: uuid.UUID) -> None:
        await auth.db.execute(
            update(MediaAsset)
            .where(
                MediaAsset.id.in_(
                    select(ProfilePhoto.media_asset_id).where(ProfilePhoto.user_id == other)
                )
            )
            .values(status=MediaStatus.REJECTED)
        )

    async def unverified(other: uuid.UUID) -> None:
        await auth.db.execute(update(User).where(User.id == other).values(human_verified_at=None))

    async def left_campus(other: uuid.UUID) -> None:
        await auth.db.execute(
            update(CollegeMembership)
            .where(CollegeMembership.user_id == other)
            .values(college_id=elsewhere)
        )

    for spoil in (no_photo, unverified, left_campus):
        other = await user_of(auth, picked_id(await made(auth)))
        await spoil(other)
        await auth.db.commit()
        state = await get_pick(auth)
        assert state["status"] == "ready", (spoil.__name__, state)
        assert state["pick"] is None
        (row,) = [r for r in await rows(auth, student) if r.picked_user_id == other]
        assert row.void_at is not None
    # Each void pick left the allowance unspent.
    assert (await made(auth))["status"] == "used"
    stored = await rows(auth, student)
    assert sorted(row.void_at is None for row in stored) == [False, False, False, True]


async def test_used_when_the_asker_acted_elsewhere(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    student = await asker(auth)

    first = picked_id(await made(auth))
    passed = await auth.client.post("/v1/discovery/passes", json={"profileId": first})
    assert passed.status_code == 204, passed.text
    state = await get_pick(auth)
    assert state["status"] == "used"
    assert picked_id(state) == first
    assert state["pick"]["liked"] is False

    clock.now = MONDAY + WEEK
    second = picked_id(await made(auth))
    assert second != first
    auth.db.add(Like(from_user_id=student.user_id, to_user_id=await user_of(auth, second)))
    await auth.db.commit()
    state = await get_pick(auth)
    assert state["status"] == "used"
    assert picked_id(state) == second
    assert state["pick"]["liked"] is True
    assert all(row.void_at is None for row in await rows(auth, student))


async def test_never_the_same_person_twice(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    await asker(auth)
    first = picked_id(await made(auth))
    clock.now = MONDAY + WEEK
    second = picked_id(await made(auth))
    assert second != first
    # Both are still undecided in Discover, but neither is picked again.
    clock.now = MONDAY + 2 * WEEK
    body = await made(auth)
    assert body["status"] == "none"
    assert body["pick"] is None


# --- the numbers --------------------------------------------------------------------------------


async def test_small_counts_are_null(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    await asker(auth)
    body = await made(auth)
    assert body["pick"]["counts"][0] is None
    assert body["pick"]["counts"] == [None, None, None]


async def test_nobody_fits_spends_nothing(auth: AuthHarness, clock: Clock) -> None:
    student = await asker(auth)
    body = await made(auth)
    assert body["status"] == "none"
    assert body["pick"] is None
    assert await rows(auth, student) == []
    assert (await get_pick(auth))["status"] == "ready"

    await candidates(auth, 1)
    act_as(auth, student)
    later = await made(auth)
    assert later["status"] == "used"
    assert later["pick"] is not None
    assert len(await rows(auth, student)) == 1


# --- the deck, the plans, the limit -------------------------------------------------------------


async def test_deck_order_unchanged(auth: AuthHarness) -> None:
    first = await make_student(auth)
    second = await make_student(auth)
    viewer = await make_student(auth)
    old = datetime.now(UTC) - timedelta(days=30)
    for student in (first, second):
        await auth.db.execute(
            update(Profile)
            .where(Profile.user_id == student.user_id)
            .values(onboarding_completed_at=old)
        )
    await auth.db.commit()
    act_as(auth, viewer)
    order = await feed_ids(auth)
    behind = first if order.index(first.public_id) > order.index(second.public_id) else second
    await like_directly(auth, behind, viewer)
    # Someone who already liked the viewer still leads the deck.
    assert (await feed_ids(auth))[0] == behind.public_id

    # And the deck's score is the one with the boosts, unless asked otherwise.
    college = await auth.db.scalar(select(College).where(College.slug == "test-college"))
    assert college is not None
    me = await viewer_for(auth.db, viewer.user_id, college)
    now = datetime.now(UTC)

    def sql(**switch: bool) -> str:
        score, _shared = _sql_score(me, now, None, **switch)
        return str(score.compile(dialect=postgresql.dialect()))

    assert sql() == sql(boosts=True)
    assert sql(boosts=False) != sql()
    assert "likes" in sql()
    assert "likes" not in sql(boosts=False)


async def test_plans_carry_the_pick_allowance(auth: AuthHarness) -> None:
    found = (await auth.db.execute(select(Plan.id, Plan.pick_allowance, Plan.pick_period))).all()
    assert {row.id: (row.pick_allowance, row.pick_period) for row in found} == {
        "free": (1, "week"),
        "crush_weekly": (1, "week"),
        "crush_plus_weekly": (1, "week"),
        "crush_plus_monthly": (1, "day"),
    }


async def test_rate_limited(auth: AuthHarness, clock: Clock) -> None:
    student = await asker(auth)
    statuses = [(await post_pick(auth)).status_code for _ in range(11)]
    assert statuses == [200] * 10 + [429]
    assert (
        await auth.db.scalar(
            select(func.count())
            .select_from(SetMeUpPick)
            .where(SetMeUpPick.user_id == student.user_id)
        )
        == 0
    )


# --- liking the pick ----------------------------------------------------------------------------


async def like_pick(auth: AuthHarness, public_id: str, source: str = "pick") -> httpx.Response:
    return await auth.client.post(
        "/v1/likes",
        json={"profileId": public_id, "source": source},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )


async def liked_pick(auth: AuthHarness, public_id: str) -> dict[str, Any]:
    response = await like_pick(auth, public_id)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_free_like_on_free_at_zero_swaps(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    student = await asker(auth)
    picked = picked_id(await made(auth))
    for _ in range(7):
        await liked(auth, await likeable(auth))
    assert (await quota(auth))["remaining"] == 0
    assert (await like(auth, await likeable(auth))).json()["outcome"] == "no_likes"

    result = await liked_pick(auth, picked)
    assert result["outcome"] == "liked"
    assert (await quota(auth))["used"] == 7
    assert (
        await auth.db.scalar(
            select(func.count())
            .select_from(Like)
            .where(
                Like.from_user_id == student.user_id, Like.to_user_id == await user_of(auth, picked)
            )
        )
        == 1
    )
    stored = (await rows(auth, student))[0]
    assert stored.liked_at is not None
    state = await get_pick(auth)
    assert state["pick"]["liked"] is True


async def test_liking_the_pick_from_the_deck_is_free_on_free(
    auth: AuthHarness, clock: Clock
) -> None:
    """The pick usually sits near the top of Discover: liking them there (or
    anywhere) is the same free like the sheet offered."""
    await candidates(auth, 2)
    student = await asker(auth)
    picked = picked_id(await made(auth))
    for _ in range(7):
        await liked(auth, await likeable(auth))
    assert (await quota(auth))["remaining"] == 0

    result = await liked(auth, picked)  # source "deck"
    assert result["outcome"] == "liked"
    after = await quota(auth)
    assert (after["used"], after["remaining"]) == (7, 0)
    assert (await rows(auth, student))[0].liked_at is not None
    state = await get_pick(auth)
    assert state["pick"]["liked"] is True


async def test_liking_the_pick_from_the_deck_marks_it_on_paid_plans(
    auth: AuthHarness, clock: Clock
) -> None:
    await candidates(auth, 2)
    student = await asker(auth)
    await on_plan(auth, student, "crush_weekly", MONDAY - DAY, MONDAY + 3 * WEEK)
    picked = picked_id(await made(auth))
    before = (await quota(auth))["used"]
    assert (await liked(auth, picked))["outcome"] == "liked"
    assert (await quota(auth))["used"] == before + 1  # a swap, as from the sheet
    assert (await rows(auth, student))[0].liked_at is not None


async def test_pick_like_spends_a_swap_on_crush_and_crush_plus(
    auth: AuthHarness, clock: Clock
) -> None:
    await candidates(auth, 4)
    student = await asker(auth)
    await on_plan(auth, student, "crush_weekly", MONDAY - DAY, MONDAY + 3 * WEEK)
    first = picked_id(await made(auth))
    await liked(auth, await likeable(auth))
    before = (await quota(auth))["used"]
    assert (await liked_pick(auth, first))["outcome"] == "liked"
    assert (await quota(auth))["used"] == before + 1

    # Crush+ sets you up every day, and a like is still a swap.
    await on_plan(auth, student, "crush_plus_monthly", MONDAY + WEEK, MONDAY + 5 * WEEK)
    clock.now = MONDAY + WEEK + DAY
    second = picked_id(await made(auth))
    await liked(auth, await likeable(auth))
    before = (await quota(auth))["used"]
    assert (await liked_pick(auth, second))["outcome"] == "liked"
    assert (await quota(auth))["used"] == before + 1


async def test_pick_like_with_no_swaps_left_on_crush_is_no_likes(
    auth: AuthHarness, clock: Clock
) -> None:
    await candidates(auth, 3)
    student = await asker(auth)
    await on_plan(auth, student, "crush_weekly", MONDAY - DAY, MONDAY + 3 * WEEK)
    picked = picked_id(await made(auth))
    await liked(auth, await likeable(auth))
    await auth.db.execute(update(QuotaPeriod).values(used=QuotaPeriod.allowance))
    await auth.db.commit()

    result = await liked_pick(auth, picked)
    assert result["outcome"] == "no_likes"
    assert (
        await auth.db.scalar(
            select(func.count())
            .select_from(Like)
            .where(Like.to_user_id == await user_of(auth, picked))
        )
        == 0
    )
    assert (await rows(auth, student))[0].liked_at is None


async def test_source_pick_for_someone_else_is_refused(auth: AuthHarness, clock: Clock) -> None:
    others = await candidates(auth, 3)
    await asker(auth)
    # No pick yet.
    response = await like_pick(auth, others[0].public_id)
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "not_your_pick"

    picked = picked_id(await made(auth))
    stranger = next(o for o in others if o.public_id != picked)
    response = await like_pick(auth, stranger.public_id)
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "not_your_pick"
    assert (await like(auth, stranger)).status_code == 200  # the deck still works
    assert (await quota(auth))["used"] == 1


async def test_picked_person_sees_an_ordinary_like(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    student = await asker(auth)
    picked = picked_id(await made(auth))
    other = await likeable(auth)
    await liked_pick(auth, picked)
    await liked(auth, other)

    async def notice(user_id: uuid.UUID) -> tuple[Any, ...]:
        row = await auth.db.scalar(select(Notification).where(Notification.user_id == user_id))
        assert row is not None
        return row.kind, row.title, row.body, row.collapsed_count

    assert await notice(await user_of(auth, picked)) == await notice(other.user_id)

    # Nothing of the pick is stored on the like: it is the deck's own row.
    likes = (await auth.db.scalars(select(Like).where(Like.from_user_id == student.user_id))).all()
    assert len(likes) == 2
    assert {tuple(sorted(row.__dict__.keys())) for row in likes}.__len__() == 1


async def test_pick_like_back_makes_a_match(auth: AuthHarness, clock: Clock) -> None:
    await candidates(auth, 2)
    student = await asker(auth)
    picked = picked_id(await made(auth))
    auth.db.add(Like(from_user_id=await user_of(auth, picked), to_user_id=student.user_id))
    await auth.db.commit()

    result = await liked_pick(auth, picked)
    assert result["outcome"] == "matched"
    assert result["matchId"] is not None
    assert (await quota(auth))["used"] == 0
