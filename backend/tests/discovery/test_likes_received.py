"""People who like you (L2): pending likers only; "Show me" applies, filters don't.
A paid plan shows them all; Free shows the newest and counts the rest."""

from __future__ import annotations

from typing import Any

from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import (
    act_as,
    like_directly,
    make_student,
    match_directly,
    set_preferences,
)
from tests.likes.conftest import grant


async def received(auth: AuthHarness) -> list[dict[str, Any]]:
    response = await auth.client.get("/v1/likes/received")
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


async def test_pending_likers_newest_first(auth: AuthHarness) -> None:
    older = await make_student(auth, identity="woman")
    newer = await make_student(auth, identity="man", program="Civil")
    answered = await make_student(auth)
    passed = await make_student(auth)
    matched = await make_student(auth)
    blocked = await make_student(auth)
    viewer = await make_student(auth)
    assert await received(auth) == []  # nobody yet
    await grant(auth, (await auth.client.get("/v1/me")).json()["email"], "crush_weekly")

    for liker in (older, newer, answered, passed, matched, blocked):
        await like_directly(auth, liker, viewer)
    await like_directly(auth, viewer, answered)  # liked back
    await match_directly(auth, viewer, matched)
    act_as(auth, viewer)
    await auth.client.post("/v1/discovery/passes", json={"profileId": passed.public_id})
    await auth.client.post("/v1/blocks", json={"profileId": blocked.public_id})

    items = await received(auth)
    assert [item["profile"]["id"] for item in items] == [newer.public_id, older.public_id]
    assert items[1]["signals"]  # the same shared context as Discover

    # "Show me" narrows it; the filters don't.
    assert (await set_preferences(auth, genderPref="women")).status_code == 200
    assert [i["profile"]["id"] for i in await received(auth)] == [older.public_id]
    await set_preferences(auth, genderPref="everyone", filters={"programs": ["Electrical"]})
    assert len(await received(auth)) == 2


async def test_likes_received_are_only_ever_your_own(auth: AuthHarness) -> None:
    liker = await make_student(auth)
    someone_else = await make_student(auth)
    viewer = await make_student(auth)
    await like_directly(auth, liker, someone_else)
    act_as(auth, viewer)
    assert await received(auth) == []
    act_as(auth, someone_else)
    assert [i["profile"]["id"] for i in await received(auth)] == [liker.public_id]


async def test_free_sees_the_newest_and_how_many_more(auth: AuthHarness) -> None:
    """Who the others are is what Crush is for, so the server doesn't send them:
    not their names, not their photos, not even their ids."""
    likers = [await make_student(auth) for _ in range(3)]
    viewer = await make_student(auth)
    for liker in likers:
        await like_directly(auth, liker, viewer)
    act_as(auth, viewer)

    response = await auth.client.get("/v1/likes/received")
    assert response.status_code == 200, response.text
    body = response.json()
    assert [item["profile"]["id"] for item in body["items"]] == [likers[-1].public_id]
    assert body["hidden"] == 2
    for hidden in likers[:-1]:
        assert hidden.public_id not in response.text
        assert hidden.username not in response.text

    # Paying shows everyone.
    await grant(auth, (await auth.client.get("/v1/me")).json()["email"], "crush_weekly")
    body = (await auth.client.get("/v1/likes/received")).json()
    assert len(body["items"]) == 3
    assert body["hidden"] == 0
