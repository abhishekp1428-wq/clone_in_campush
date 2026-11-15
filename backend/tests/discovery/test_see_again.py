"""Asking to see somebody again, from a Campus post.

Discover is the only way to reach a person, there is no search, and a pass is
final — Undo covers the last decision only. So a student who passed on somebody
on Tuesday and thought better of it on Thursday had no way back at all. Campus
is where they see that face again, and this is the way back from there.
"""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import select

from app.db.models import Pass
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import Student, act_as, feed, make_student

pytestmark = pytest.mark.integration


async def _see_again(harness: AuthHarness, student: Student) -> Any:
    return await harness.client.post(
        "/v1/discovery/see-again", json={"profileId": str(student.public_id)}
    )


async def _pass_on(harness: AuthHarness, student: Student) -> None:
    response = await harness.client.post(
        "/v1/discovery/passes", json={"profileId": str(student.public_id)}
    )
    assert response.status_code == 204, response.text


def _names(page: dict[str, Any]) -> list[str]:
    return [item["profile"]["name"] for item in page["items"]]


async def test_a_passed_student_comes_back_at_the_front_of_the_deck(auth: AuthHarness) -> None:
    shreya = await make_student(auth, name="Shreya Verma")
    await make_student(auth, name="Dev Sharma")
    await make_student(auth, name="Isha Nair")
    me = await make_student(auth, name="Abhay Singh")

    await _pass_on(auth, shreya)
    assert "Shreya Verma" not in _names(await feed(auth))

    assert (await _see_again(auth, shreya)).status_code == 204
    # Back in the deck, and first: this is the one piece of ranking the student
    # asked for by name.
    assert _names(await feed(auth))[0] == "Shreya Verma"
    gone = await auth.db.scalar(
        select(Pass).where(Pass.from_user_id == me.user_id, Pass.to_user_id == shreya.user_id)
    )
    assert gone is None


async def test_it_changes_nothing_for_the_other_student(auth: AuthHarness) -> None:
    """One-sided and silent, like every other decision in Discover. They were
    never told they had been passed on, and they are not told about this."""
    shreya = await make_student(auth, name="Shreya Verma")
    me = await make_student(auth, name="Abhay Singh")
    await _pass_on(auth, shreya)

    act_as(auth, shreya)
    before = (await auth.client.get("/v1/notifications")).json()["items"]

    act_as(auth, me)
    assert (await _see_again(auth, shreya)).status_code == 204

    act_as(auth, shreya)
    after = (await auth.client.get("/v1/notifications")).json()["items"]
    # Not "no notifications" — she already has the campus one from him joining.
    # Nothing *new*, which is the claim: she is never told either that she was
    # passed on or that she was asked for again.
    assert after == before
    # And he is simply in her deck, as he always was.
    assert "Abhay Singh" in _names(await feed(auth))


async def test_someone_never_passed_on_is_promoted_just_the_same(auth: AuthHarness) -> None:
    """The button is on a Campus post, and the student may not have reached
    them in the deck yet. Nothing to undo is not a reason to refuse."""
    shreya = await make_student(auth, name="Shreya Verma")
    for name in ("Dev Sharma", "Isha Nair", "Kiran Das"):
        await make_student(auth, name=name)
    await make_student(auth, name="Abhay Singh")

    assert (await _see_again(auth, shreya)).status_code == 204
    assert _names(await feed(auth))[0] == "Shreya Verma"


async def test_deciding_on_them_ends_the_place_held_in_the_deck(auth: AuthHarness) -> None:
    shreya = await make_student(auth, name="Shreya Verma")
    await make_student(auth, name="Dev Sharma")
    await make_student(auth, name="Abhay Singh")
    await _pass_on(auth, shreya)
    await _see_again(auth, shreya)

    await _pass_on(auth, shreya)
    assert "Shreya Verma" not in _names(await feed(auth))


async def test_an_already_liked_student_is_refused_in_words(auth: AuthHarness) -> None:
    shreya = await make_student(auth, name="Shreya Verma")
    await make_student(auth, name="Abhay Singh")
    liked = await auth.client.post(
        "/v1/likes",
        json={"profileId": str(shreya.public_id)},
        headers={"Idempotency-Key": "a" * 16},
    )
    assert liked.status_code == 200, liked.text

    refused = await _see_again(auth, shreya)
    assert refused.status_code == 409
    assert refused.json()["code"] == "already_liked"


async def test_a_match_says_to_open_the_chat_instead(auth: AuthHarness) -> None:
    shreya = await make_student(auth, name="Shreya Verma")
    me = await make_student(auth, name="Abhay Singh")
    for liker, target in ((me, shreya), (shreya, me)):
        act_as(auth, liker)
        liked = await auth.client.post(
            "/v1/likes",
            json={"profileId": str(target.public_id)},
            headers={"Idempotency-Key": f"{liker.username}-key"[:32].ljust(16, "x")},
        )
        assert liked.status_code == 200, liked.text

    act_as(auth, me)
    refused = await _see_again(auth, shreya)
    assert refused.status_code == 409
    assert refused.json()["code"] == "already_matched"


async def test_another_campus_is_not_found(auth: AuthHarness) -> None:
    from tests.discovery.conftest import other_campus_student

    elsewhere = await other_campus_student(auth, name="Faraway Student")
    await make_student(auth, name="Abhay Singh")
    assert (await _see_again(auth, elsewhere)).status_code == 404


async def test_it_needs_a_verified_student(auth: AuthHarness) -> None:
    shreya = await make_student(auth, name="Shreya Verma")
    auth.client.cookies.clear()
    assert (await _see_again(auth, shreya)).status_code == 401
