"""The notifications that bring people back, and the settings that stop them.

- A like: "Someone likes you", then "N people like you this week". Never named.
- A match: the student who liked first hears it (the other one saw it happen).
- Someone new on the campus: once a day, counted, never named, and only to
  people whose "Show me" includes them.
- Each kind has its switch in Settings, kept on the server.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.db.enums import NotificationKind
from app.db.models import Notification
from app.modules.notifications.service import announce_arrival
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import act_as, make_student, set_preferences
from tests.likes.conftest import liked


async def _mine(auth: AuthHarness, kind: str | None = None) -> list[dict[str, Any]]:
    # "Someone new on campus" is written from the outbox after a sign-up
    # commits (A2), so whatever is queued is delivered before reading.
    await auth.app.state.outbox.drain()
    response = await auth.client.get("/v1/notifications")
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return [item for item in items if kind is None or item["kind"] == kind]


async def _set(auth: AuthHarness, **changes: bool) -> None:
    response = await auth.client.patch("/v1/me/settings", json=changes)
    assert response.status_code == 200, response.text


async def test_likes_are_counted_by_the_week_and_never_named(auth: AuthHarness) -> None:
    liked_one = await make_student(auth)
    first = await make_student(auth)
    assert (await liked(auth, liked_one.public_id))["outcome"] == "liked"
    act_as(auth, liked_one)
    [note] = await _mine(auth, "like")
    assert (note["title"], note["read"]) == ("Someone likes you", False)

    second = await make_student(auth)
    assert (await liked(auth, liked_one.public_id))["outcome"] == "liked"
    act_as(auth, liked_one)
    [note] = await _mine(auth, "like")  # still one notification
    assert (note["title"], note["collapsedCount"]) == ("2 people like you this week", 2)
    for liker in (first, second):
        assert liker.username not in str(note)


async def test_turning_likes_off_stops_them(auth: AuthHarness) -> None:
    liked_one = await make_student(auth)
    await _set(auth, notifyLikes=False)
    await make_student(auth)
    await liked(auth, liked_one.public_id)
    act_as(auth, liked_one)
    assert await _mine(auth, "like") == []


async def test_a_match_is_news_for_whoever_liked_first(auth: AuthHarness) -> None:
    alice = await make_student(auth)
    bob = await make_student(auth)
    await liked(auth, alice.public_id)  # Bob likes Alice
    act_as(auth, alice)
    answered = await liked(auth, bob.public_id)  # Alice likes back: a match
    assert answered["outcome"] == "matched"

    act_as(auth, bob)
    [match] = [n for n in await _mine(auth) if n["kind"] == "match"]
    assert match["sourceId"] == answered["matchId"]  # opens the Duo
    assert match["title"] == "It's a match"
    act_as(auth, alice)  # she saw it happen
    assert [n for n in await _mine(auth) if n["kind"] == "match"] == []


async def test_someone_new_on_campus_is_news_once_a_day(auth: AuthHarness) -> None:
    resident = await make_student(auth)
    await make_student(auth)
    act_as(auth, resident)
    [note] = [n for n in await _mine(auth) if n["kind"] == "campus"]
    assert note["title"] == "Someone new on campus"

    await make_student(auth)
    act_as(auth, resident)
    [note] = [n for n in await _mine(auth) if n["kind"] == "campus"]
    assert (note["title"], note["collapsedCount"]) == ("2 new people on campus today", 2)


async def test_signing_up_writes_no_notices_inside_its_own_transaction(
    auth: AuthHarness,
) -> None:
    """A2: every sign-up wrote a row for everyone on the campus in its own
    transaction, and two at once deadlocked. Now the sign-up only queues the
    news; the notices are written after it commits."""
    resident = await make_student(auth)
    await auth.app.state.outbox.drain()
    await make_student(auth)
    waiting = await auth.db.scalar(
        select(Notification.id).where(
            Notification.user_id == resident.user_id, Notification.kind == NotificationKind.CAMPUS
        )
    )
    assert waiting is None  # nothing yet: the event is queued, not delivered
    act_as(auth, resident)
    [note] = await _mine(auth, "campus")  # delivered now
    assert note["collapsedCount"] == 1


async def test_an_arrival_delivered_twice_is_counted_once(auth: AuthHarness) -> None:
    """The outbox delivers at least once; a second delivery changes nothing."""
    resident = await make_student(auth)
    newcomer = await make_student(auth)
    await auth.app.state.outbox.drain()
    async with auth.app.state.db.session() as db:
        assert await announce_arrival(db, newcomer.user_id) == 0
    act_as(auth, resident)
    [note] = await _mine(auth, "campus")
    assert (note["title"], note["collapsedCount"]) == ("Someone new on campus", 1)


async def test_new_people_follow_show_me_and_the_switch(auth: AuthHarness) -> None:
    only_men = await make_student(auth)
    assert (await set_preferences(auth, genderPref="men")).status_code == 200
    switched_off = await make_student(auth)
    await _set(auth, notifyNewPeople=False)

    async def campus_count() -> int:
        return sum(n["collapsedCount"] for n in await _mine(auth) if n["kind"] == "campus")

    before = {}
    for student in (only_men, switched_off):
        act_as(auth, student)
        before[student.username] = await campus_count()

    await make_student(auth, identity="woman")
    for student in (only_men, switched_off):
        act_as(auth, student)
        assert await campus_count() == before[student.username], student.username


async def test_the_new_person_isnt_told_about_themselves(auth: AuthHarness) -> None:
    newcomer = await make_student(auth)
    rows = await auth.db.scalars(
        select(Notification).where(
            Notification.user_id == newcomer.user_id,
            Notification.kind == NotificationKind.CAMPUS,
        )
    )
    assert list(rows) == []


async def test_the_switch_is_kept_on_the_server(auth: AuthHarness) -> None:
    await make_student(auth)
    assert (await auth.client.get("/v1/me/settings")).json()["notifyNewPeople"] is True
    await _set(auth, notifyNewPeople=False)
    assert (await auth.client.get("/v1/me/settings")).json()["notifyNewPeople"] is False
