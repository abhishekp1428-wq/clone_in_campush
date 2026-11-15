"""One campus cannot reach another, by any route a student can take.

Campus Crush is one college at a time. That is not a filter on Discover, it is
the shape of the product: a student should not be able to see, name, like,
pass, block, report or play with somebody at another college, and should not be
able to tell whether that person exists at all.

Each module enforces this for itself, which is the right place for it — and is
also how one of them came to be missed. ``/v1/profiles/{username}`` checked
that the person it found had a campus, never that it was the *viewer's*, so any
student could read whole profiles at another college by guessing handles.
Discover was scoped, so nothing looked wrong.

So this file is deliberately not a unit test of any one module. It walks every
route a student can use to name another student and asserts the same answer
from all of them, so a new route that forgets fails here rather than in a
stranger's hands.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from tests.auth.conftest import AuthHarness
from tests.campus.conftest import campus_photo
from tests.discovery.conftest import Student, act_as, make_student, other_campus_student
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration

#: Not found, or refused: never a 200. A 404 is what the app already answers
#: for a blocked pair, and is the only answer that doesn't confirm the person
#: is real — the whole point, since a handle or an id can be guessed at.
SHUT_OUT = {403, 404, 422}


async def _post(harness: AuthHarness) -> dict[str, Any]:
    asset_id = await campus_photo(harness)
    response = await harness.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": "Canteen, golden hour"}
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


@pytest.fixture
async def two_campuses(auth: AuthHarness) -> tuple[Student, dict[str, Any], Student]:
    """A student and a post on one campus; a student on another, signed in."""
    far = await other_campus_student(auth, username="faraway")
    far_post = await _post(auth)
    near = await make_student(auth, username="athome")
    return far, far_post, near


async def test_a_student_cannot_reach_another_campus_by_any_route(
    auth: AuthHarness, two_campuses: tuple[Student, dict[str, Any], Student]
) -> None:
    far, far_post, _near = two_campuses
    them, post_id = str(far.public_id), far_post["id"]

    answers = {
        "profile by handle": await auth.client.get("/v1/profiles/faraway"),
        "profile by id": await auth.client.get(f"/v1/discovery/profiles/{them}"),
        "like": await auth.client.post(
            "/v1/likes", json={"profileId": them}, headers={"Idempotency-Key": uuid.uuid4().hex}
        ),
        "pass": await auth.client.post("/v1/discovery/passes", json={"profileId": them}),
        "block": await auth.client.post("/v1/blocks", json={"profileId": them}),
        "report": await auth.client.post(
            "/v1/reports",
            json={"subjectType": "profile", "subjectId": them, "reason": "fake_or_spam"},
        ),
        "like their post": await auth.client.put(f"/v1/campus/posts/{post_id}/like"),
        "delete their post": await auth.client.delete(f"/v1/campus/posts/{post_id}"),
        "report their post": await auth.client.post(
            "/v1/reports",
            json={"subjectType": "post", "subjectId": post_id, "reason": "fake_or_spam"},
        ),
        "invite them to a game": await auth.client.post(
            "/v1/campus/games/invites", json={"postId": post_id}
        ),
    }
    leaked = {
        route: (r.status_code, r.text[:200])
        for route, r in answers.items()
        if r.status_code not in SHUT_OUT
    }
    assert not leaked, f"these reached another campus: {leaked}"


async def test_neither_feed_shows_the_other_campus(
    auth: AuthHarness, two_campuses: tuple[Student, dict[str, Any], Student]
) -> None:
    """The listing routes name nobody, so they can't 404 — they must simply
    not contain them."""
    far, far_post, _near = two_campuses

    discover = (await auth.client.get("/v1/discovery/feed")).json()
    assert str(far.public_id) not in str(discover)

    campus = (await auth.client.get("/v1/campus/feed")).json()
    assert far_post["id"] not in str(campus)
    assert "Canteen, golden hour" not in str(campus)


async def test_the_same_routes_work_on_the_student_s_own_campus(
    auth: AuthHarness, two_campuses: tuple[Student, dict[str, Any], Student]
) -> None:
    """The mirror of the first test, so it cannot pass by refusing everybody.

    Without this, a route that 404s for its own campus too would look like
    perfect isolation.
    """
    _far, _far_post, near = two_campuses
    neighbour = await make_student(auth, username="nextdoor")
    their_post = await _post(auth)
    act_as(auth, near)

    assert (await auth.client.get("/v1/profiles/nextdoor")).status_code == 200
    assert (
        await auth.client.get(f"/v1/discovery/profiles/{neighbour.public_id}")
    ).status_code == 200
    assert (await auth.client.put(f"/v1/campus/posts/{their_post['id']}/like")).status_code == 200
    assert (
        await auth.client.post(
            "/v1/likes",
            json={"profileId": str(neighbour.public_id)},
            headers={"Idempotency-Key": uuid.uuid4().hex},
        )
    ).status_code == 200


async def test_the_same_handle_can_exist_on_two_campuses(auth: AuthHarness) -> None:
    """A handle belongs to a campus, not to the whole product.

    Globally unique handles meant the first student anywhere to take @rahul
    took it from everybody — and the one who arrived second was refused a name
    for a reason they could not be shown, the refusal being the only way they
    could learn that somebody, somewhere, existed.
    """
    await other_campus_student(auth, username="rahul")
    near = await make_student(auth, username="rahul")
    assert near.username == "rahul"

    # Each sees their own, and neither sees the other's.
    mine = await auth.client.get("/v1/profiles/rahul")
    assert mine.status_code == 200, mine.text
    assert mine.json()["id"] == str(near.public_id)


async def test_a_handle_is_still_taken_once_on_a_campus(auth: AuthHarness) -> None:
    """Per campus, not free-for-all: the rule still holds where it matters."""
    await make_student(auth, username="taken")
    auth.client.cookies.clear()
    await verified_student(auth)

    asked = await auth.client.post(
        "/v1/profile/usernames/availability", json={"usernames": ["taken", "untaken"]}
    )
    assert asked.status_code == 200, asked.text
    assert asked.json()["available"] == ["untaken"]
