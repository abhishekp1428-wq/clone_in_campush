"""Incognito in Discover (decision D3).

A student in incognito is hidden from anyone they have not already liked, and
visible to anyone they have. The rule is a nested `NOT EXISTS` over
`user_settings` and `likes`, so its SQL is worth asserting rather than reading:
getting the correlation wrong either hides nobody (a privacy failure) or hides
everybody (an empty campus).

Nothing covered this rule before.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.discovery.conftest import Student, act_as, feed_ids, make_student

pytestmark = pytest.mark.integration


async def _set_incognito(harness: AuthHarness, on: bool) -> None:
    response = await harness.client.patch("/v1/me/settings", json={"incognito": on})
    assert response.status_code == 200, response.text
    assert response.json()["incognito"] is on


async def _like(harness: AuthHarness, target: Student) -> dict[str, Any]:
    response = await harness.client.post(
        "/v1/likes",
        json={"profileId": target.public_id},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_incognito_hides_a_student_from_people_they_have_not_liked(
    auth: AuthHarness,  # noqa: F811
) -> None:
    hidden = await make_student(auth)
    viewer = await make_student(auth)

    # Visible to begin with.
    act_as(auth, viewer)
    assert hidden.public_id in await feed_ids(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)

    act_as(auth, viewer)
    assert hidden.public_id not in await feed_ids(auth)


async def test_incognito_still_shows_them_to_someone_they_liked(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """Incognito is about browsing, not about hiding from someone you reached
    out to: otherwise a like could never be returned."""
    hidden = await make_student(auth)
    viewer = await make_student(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)
    await _like(auth, viewer)

    act_as(auth, viewer)
    assert hidden.public_id in await feed_ids(auth)


async def test_incognito_hides_only_the_student_who_turned_it_on(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """The nested EXISTS has to correlate to the candidate row. If it does not,
    one student going incognito empties the whole campus."""
    hidden = await make_student(auth)
    visible = await make_student(auth)
    viewer = await make_student(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)

    act_as(auth, viewer)
    shown = await feed_ids(auth)
    assert hidden.public_id not in shown
    assert visible.public_id in shown


async def test_turning_incognito_off_puts_them_back(auth: AuthHarness) -> None:  # noqa: F811
    hidden = await make_student(auth)
    viewer = await make_student(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)
    act_as(auth, viewer)
    assert hidden.public_id not in await feed_ids(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, False)
    act_as(auth, viewer)
    assert hidden.public_id in await feed_ids(auth)


async def test_incognito_does_not_hide_the_student_from_their_own_discover(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """Going incognito hides you from others; it does not stop you browsing."""
    hidden = await make_student(auth)
    other = await make_student(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)
    assert other.public_id in await feed_ids(auth)


async def test_the_filter_count_agrees_with_the_feed(auth: AuthHarness) -> None:  # noqa: F811
    """The filter sheet's count and the deck must not disagree about who is
    visible, or the sheet promises people the deck will never show."""
    hidden = await make_student(auth)
    await make_student(auth)
    viewer = await make_student(auth)

    act_as(auth, hidden)
    await _set_incognito(auth, True)

    act_as(auth, viewer)
    shown = await feed_ids(auth)
    count = (await auth.client.get("/v1/discovery/count")).json()["count"]
    assert count == len(shown)
