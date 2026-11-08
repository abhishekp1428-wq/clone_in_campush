"""The Discover boosts: who already liked you, who opens the app, who's new.

Two candidates the viewer shares exactly as much with differ in one thing each
test, so only the boost can decide which comes first. Nothing on a card says it
was boosted.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.db.models import Profile, User
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import Student, act_as, feed, like_directly, make_student


async def _two_alike_and_a_viewer(auth: AuthHarness) -> tuple[Student, Student, Student]:
    first = await make_student(auth)
    second = await make_student(auth)
    viewer = await make_student(auth)
    # Neither is new, and neither has opened the app lately: no boost yet.
    old = datetime.now(UTC) - timedelta(days=30)
    for student in (first, second):
        await auth.db.execute(
            update(Profile)
            .where(Profile.user_id == student.user_id)
            .values(onboarding_completed_at=old)
        )
    await auth.db.commit()
    return first, second, viewer


async def _order(auth: AuthHarness) -> list[str]:
    return [item["profile"]["id"] for item in (await feed(auth))["items"]]


async def _which_is_last(auth: AuthHarness, a: Student, b: Student) -> Student:
    """Without a boost, the per-viewer shuffle decides: the one it puts second."""
    order = await _order(auth)
    return a if order.index(a.public_id) > order.index(b.public_id) else b


async def test_someone_who_liked_you_comes_first(auth: AuthHarness) -> None:
    first, second, viewer = await _two_alike_and_a_viewer(auth)
    act_as(auth, viewer)
    behind = await _which_is_last(auth, first, second)
    await like_directly(auth, behind, viewer)
    act_as(auth, viewer)
    assert (await _order(auth))[0] == behind.public_id
    # And the card doesn't say why.
    card = (await feed(auth))["items"][0]
    assert "boost" not in str(card).lower()
    assert "likedyou" not in str(card).lower()


async def test_someone_who_opens_the_app_comes_first(auth: AuthHarness) -> None:
    first, second, viewer = await _two_alike_and_a_viewer(auth)
    act_as(auth, viewer)
    behind = await _which_is_last(auth, first, second)
    await auth.db.execute(
        update(User)
        .where(User.id == behind.user_id)
        .values(last_active_at=datetime.now(UTC) - timedelta(hours=5))
    )
    await auth.db.commit()
    assert (await _order(auth))[0] == behind.public_id


async def test_someone_new_comes_first(auth: AuthHarness) -> None:
    first, second, viewer = await _two_alike_and_a_viewer(auth)
    act_as(auth, viewer)
    behind = await _which_is_last(auth, first, second)
    await auth.db.execute(
        update(Profile)
        .where(Profile.user_id == behind.user_id)
        .values(onboarding_completed_at=datetime.now(UTC) - timedelta(hours=3))
    )
    await auth.db.commit()
    assert (await _order(auth))[0] == behind.public_id


async def test_being_new_wears_off(auth: AuthHarness) -> None:
    first, second, viewer = await _two_alike_and_a_viewer(auth)
    act_as(auth, viewer)
    before = await _order(auth)
    behind = await _which_is_last(auth, first, second)
    await auth.db.execute(
        update(Profile)
        .where(Profile.user_id == behind.user_id)
        .values(onboarding_completed_at=datetime.now(UTC) - timedelta(days=3))
    )
    await auth.db.commit()
    assert await _order(auth) == before
