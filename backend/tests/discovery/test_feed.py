"""The Discover feed: who is eligible, the order, pages, filters and privacy."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import select

from app.db.models import Profile
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import (
    act_as,
    feed,
    feed_ids,
    like_directly,
    make_student,
    match_directly,
    other_campus_student,
    set_preferences,
    suspend,
    take_photos_down,
    whole_deck,
)
from tests.media.helpers import ensure_profile_photos
from tests.profiles.conftest import verified_student

NOTHING_IN_COMMON: dict[str, Any] = {
    "interests": ["Gaming", "Art", "Fashion"],
    "vibes": ["Social"],
    "campusRhythm": ["Hostel chill"],
    "firstHangout": ["Food hunt"],
    "intention": "casual_dating",
    "program": "Civil",
}


async def test_discover_needs_a_student_with_a_profile(auth: AuthHarness) -> None:
    assert (await auth.client.get("/v1/discovery/feed")).status_code == 401
    await verified_student(auth)  # verified, no profile yet
    response = await auth.client.get("/v1/discovery/feed")
    assert response.status_code == 403
    assert response.json()["code"] == "profile_required"


async def test_a_student_with_no_photo_left_leaves_the_deck_until_they_add_one(
    auth: AuthHarness,
) -> None:
    pictured = await make_student(auth)
    viewer = await make_student(auth)
    assert await whole_deck(auth) == [pictured.public_id]

    await take_photos_down(auth, pictured.user_id)
    flag = select(Profile.has_ready_photo).where(Profile.user_id == pictured.user_id)
    assert await auth.db.scalar(flag.execution_options(populate_existing=True)) is False
    assert await whole_deck(auth) == []

    act_as(auth, pictured)
    await ensure_profile_photos(auth, 2)
    assert await auth.db.scalar(flag.execution_options(populate_existing=True)) is True
    act_as(auth, viewer)
    assert await whole_deck(auth) == [pictured.public_id]


async def test_only_eligible_students_are_in_the_deck(auth: AuthHarness) -> None:
    eligible = await make_student(auth)
    suspended = await make_student(auth)
    no_photos = await make_student(auth)
    elsewhere = await other_campus_student(auth)
    viewer = await make_student(auth)
    await verified_student(auth)  # signed up and verified, never finished a profile
    await suspend(auth, suspended)
    await take_photos_down(auth, no_photos.user_id)

    act_as(auth, viewer)
    deck = await whole_deck(auth)
    assert deck == [eligible.public_id]
    assert viewer.public_id not in deck  # never yourself
    assert elsewhere.public_id not in deck


async def test_blocks_hide_both_ways_and_reports_hide_for_the_reporter(auth: AuthHarness) -> None:
    blocker = await make_student(auth)
    blocked = await make_student(auth)
    reported = await make_student(auth)
    bystander = await make_student(auth)
    viewer = await make_student(auth)

    assert (
        await auth.client.post("/v1/blocks", json={"profileId": blocked.public_id})
    ).status_code == 204
    assert (
        await auth.client.post(
            "/v1/reports",
            json={
                "subjectType": "profile",
                "subjectId": reported.public_id,
                "reason": "fake_or_spam",
            },
        )
    ).status_code == 204
    act_as(auth, blocker)
    assert (
        await auth.client.post("/v1/blocks", json={"profileId": viewer.public_id})
    ).status_code == 204

    act_as(auth, viewer)
    assert set(await whole_deck(auth)) == {bystander.public_id}
    act_as(auth, blocked)  # a block hides the blocker too
    assert viewer.public_id not in await whole_deck(auth)
    act_as(auth, bystander)  # a report only changes the reporter's deck
    assert reported.public_id in await whole_deck(auth)


async def test_decided_people_leave_the_deck(auth: AuthHarness) -> None:
    passed = await make_student(auth)
    liked = await make_student(auth)
    matched = await make_student(auth)
    undecided = await make_student(auth)
    viewer = await make_student(auth)
    await like_directly(auth, viewer, liked)
    await match_directly(auth, viewer, matched)
    assert (
        await auth.client.post("/v1/discovery/passes", json={"profileId": passed.public_id})
    ).status_code == 204
    assert await whole_deck(auth) == [undecided.public_id]


async def test_the_order_follows_what_they_share(auth: AuthHarness) -> None:
    strangers = [await make_student(auth, **NOTHING_IN_COMMON) for _ in range(2)]
    kindred = await make_student(auth)  # the same answers as the viewer
    viewer = await make_student(auth)

    page = await feed(auth)
    ids = [item["profile"]["id"] for item in page["items"]]
    assert ids[0] == kindred.public_id
    assert set(ids[1:]) == {s.public_id for s in strangers}
    kinds = [signal["kind"] for signal in page["items"][0]["signals"]]
    assert kinds[:3] == ["interests", "hangout", "intention"]
    # Branch and year order the deck but are never sent (see service._PRIVATE_SIGNALS).
    assert set(kinds) == {"interests", "hangout", "intention", "rhythm", "vibe"}
    for signal in page["items"][0]["signals"]:
        assert set(signal) == {"kind", "values"}  # never a weight or score
    assert page["items"][1]["signals"] == []  # they share only a year, which stays private
    # Stable: the same order every time.
    assert await feed_ids(auth) == ids
    act_as(auth, kindred)
    assert (await feed_ids(auth))[0] == viewer.public_id


async def test_pages_never_repeat_anyone_even_as_decisions_happen(auth: AuthHarness) -> None:
    others = [await make_student(auth) for _ in range(7)]
    await make_student(auth)  # the viewer
    first = await feed(auth, limit=3)
    assert len(first["items"]) == 3
    assert first["nextCursor"]
    seen = [item["profile"]["id"] for item in first["items"]]
    # A decision on someone already shown, and on someone not shown yet.
    later = next(o for o in others if o.public_id not in seen)
    for target in (seen[0], later.public_id):
        response = await auth.client.post("/v1/discovery/passes", json={"profileId": target})
        assert response.status_code == 204
    second = await feed(auth, limit=3, cursor=first["nextCursor"])
    rest = [item["profile"]["id"] for item in second["items"]]
    assert second["nextCursor"] is None  # 7 people: 3 shown, 1 passed ahead, 3 left
    assert len(rest) == len(set(rest)) == 3
    assert not set(rest) & set(seen)
    assert later.public_id not in rest
    assert set(seen) | set(rest) | {later.public_id} == {o.public_id for o in others}


async def test_cursors_are_opaque_and_only_work_for_their_owner(auth: AuthHarness) -> None:
    for _ in range(3):
        await make_student(auth)
    someone = await make_student(auth)
    viewer = await make_student(auth)
    cursor = (await feed(auth, limit=1))["nextCursor"]
    assert cursor
    assert re.fullmatch(r"[A-Za-z0-9_-]+", cursor)  # no readable key or score inside

    tampered = cursor[:-2] + ("AA" if not cursor.endswith("AA") else "BB")
    for bad in (tampered, "not-a-cursor", ""):
        response = await auth.client.get("/v1/discovery/feed", params={"cursor": bad or "x"})
        assert response.status_code == 400
        assert response.json()["code"] == "cursor_invalid"
    act_as(auth, someone)
    foreign = await auth.client.get("/v1/discovery/feed", params={"cursor": cursor})
    assert foreign.status_code == 400
    act_as(auth, viewer)
    assert (await set_preferences(auth, genderPref="women")).status_code == 200
    stale = await auth.client.get("/v1/discovery/feed", params={"cursor": cursor})
    assert stale.json()["code"] == "cursor_invalid"


async def test_show_me_and_filters(auth: AuthHarness) -> None:
    woman_cs = await make_student(auth, identity="woman", interests=["Music", "Travel", "Food"])
    man_cs = await make_student(auth, identity="man", interests=["Music", "Travel", "Food"])
    nonbinary = await make_student(auth, identity="non-binary")
    woman_civil = await make_student(
        auth, identity="woman", program="Civil", interests=["Gaming", "Art", "Fashion"]
    )
    await make_student(auth)

    async def deck_with(**preferences: object) -> set[str]:
        assert (await set_preferences(auth, **preferences)).status_code == 200
        return set(await whole_deck(auth))

    everyone = {woman_cs.public_id, man_cs.public_id, nonbinary.public_id, woman_civil.public_id}
    assert await deck_with(genderPref="everyone") == everyone
    assert await deck_with(genderPref="women") == {woman_cs.public_id, woman_civil.public_id}
    assert await deck_with(genderPref="men") == {man_cs.public_id}
    # Any of the values within a group…
    assert await deck_with(filters={"interests": ["Travel", "Gaming"]}) == {
        woman_cs.public_id,
        man_cs.public_id,
        woman_civil.public_id,
    }
    # …and every group together.
    assert await deck_with(
        genderPref="women", filters={"programs": ["Civil"], "interests": ["Art"]}
    ) == {woman_civil.public_id}
    assert await deck_with(filters={"intentions": ["casual_dating"]}) == set()
    saved = (await auth.client.get("/v1/me/discovery-preferences")).json()
    assert saved["filters"]["intentions"] == ["casual_dating"]


async def test_filters_only_take_listed_options(auth: AuthHarness) -> None:
    await make_student(auth)
    response = await set_preferences(
        auth, filters={"interests": ["Music", "Something I made up"], "years": ["9th year"]}
    )
    assert response.status_code == 422
    assert set(response.json()["fields"]) == {"filters.interests", "filters.years"}
    assert (await set_preferences(auth, genderPref="aliens")).status_code == 422
    assert (await set_preferences(auth, filters={"colour": ["red"]})).status_code == 422


async def test_the_filter_sheet_count(auth: AuthHarness) -> None:
    await make_student(auth, identity="woman")
    await make_student(auth, identity="man", program="Civil")
    await make_student(auth)

    async def count(**params: str | list[str]) -> int:
        response = await auth.client.get("/v1/discovery/count", params=params)
        assert response.status_code == 200, response.text
        return int(response.json()["count"])

    assert await count() == 2
    assert await count(genderPref="women") == 1
    assert await count(programs=["Civil", "Electrical"]) == 1
    assert await count(genderPref="women", programs=["Civil"]) == 0
    assert (
        await auth.client.get("/v1/discovery/count", params={"years": "9th"})
    ).status_code == 422


async def test_a_count_is_kept_a_minute_and_counted_again_after_a_decision(
    auth: AuthHarness,
) -> None:
    first = await make_student(auth, program="Civil")
    viewer = await make_student(auth)

    async def count(**params: str) -> int:
        response = await auth.client.get("/v1/discovery/count", params=params)
        assert response.status_code == 200, response.text
        return int(response.json()["count"])

    assert await count() == 1
    newcomer = await make_student(auth)
    act_as(auth, viewer)
    assert await count() == 1  # counted a moment ago
    assert await count(programs="Civil") == 1  # other filters: counted now

    passed = await auth.client.post("/v1/discovery/passes", json={"profileId": first.public_id})
    assert passed.status_code == 204, passed.text
    assert await count() == 1  # the newcomer, and not the one passed
    assert (await auth.client.delete("/v1/discovery/passes/last")).status_code == 200
    assert await count() == 2
    liked = await auth.client.post(
        "/v1/likes",
        json={"profileId": newcomer.public_id},
        headers={"Idempotency-Key": "count-then-like"},
    )
    assert liked.status_code == 200, liked.text
    assert await count() == 1
    blocked = await auth.client.post("/v1/blocks", json={"profileId": first.public_id})
    assert blocked.status_code == 204, blocked.text
    assert await count() == 0


async def test_why_the_deck_is_empty(auth: AuthHarness) -> None:
    viewer = await make_student(auth)
    assert (await feed(auth))["emptyReason"] == "none"  # nobody else here yet

    other = await make_student(auth, program="Civil")
    act_as(auth, viewer)
    assert (await set_preferences(auth, filters={"programs": ["Electrical"]})).status_code == 200
    assert (await feed(auth))["emptyReason"] == "filtered"
    assert (await set_preferences(auth, filters={})).status_code == 200
    page = await feed(auth)
    assert page["emptyReason"] is None
    assert len(page["items"]) == 1
    await auth.client.post("/v1/discovery/passes", json={"profileId": other.public_id})
    assert (await feed(auth))["emptyReason"] == "exhausted"


async def test_nothing_private_or_internal_leaves_the_server(auth: AuthHarness) -> None:
    secret = "Chews with mouth open, loudly"
    candidate = await make_student(auth, customRedFlag=secret, redFlags=["flaky", "small_lies"])
    await make_student(auth, customRedFlag="Never replies", redFlags=["hot_and_cold"])
    await auth.client.post("/v1/discovery/passes", json={"profileId": candidate.public_id})
    await auth.client.delete("/v1/discovery/passes/last")

    body = (await auth.client.get("/v1/discovery/feed")).text
    view = (await auth.client.get(f"/v1/discovery/profiles/{candidate.public_id}")).text
    count = (await auth.client.get("/v1/discovery/count")).text
    for text in (body, view, count):
        for forbidden in (secret, "flaky", "small_lies", "hot_and_cold", str(candidate.user_id)):
            assert forbidden not in text
        keys = set(re.findall(r'"([A-Za-z]+)":', text))
        assert not keys & {
            "redFlags",
            "customRedFlag",
            "birthDate",
            "identity",
            "email",
            "userId",
            "score",
            "weight",
            "rank",
            "relevance",
            "moderation",
            "status",
        }
    card = json.loads(body)["items"][0]["profile"]
    assert card["id"] == candidate.public_id
    assert card["verified"] is True


async def test_one_profile_view(auth: AuthHarness) -> None:
    other = await make_student(auth)
    elsewhere = await other_campus_student(auth)
    await make_student(auth)

    view = await auth.client.get(f"/v1/discovery/profiles/{other.public_id}")
    assert view.status_code == 200
    assert view.json()["actionable"] is True
    assert view.json()["card"]["signals"]
    await auth.client.post("/v1/discovery/passes", json={"profileId": other.public_id})
    assert (await auth.client.get(f"/v1/discovery/profiles/{other.public_id}")).json()[
        "actionable"
    ] is False
    for missing in (elsewhere.public_id, "0192f5c0-0000-7000-8000-000000000000"):
        response = await auth.client.get(f"/v1/discovery/profiles/{missing}")
        assert response.status_code == 404
        assert response.json()["code"] == "profile_not_found"
    await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    assert (await auth.client.get(f"/v1/discovery/profiles/{other.public_id}")).status_code == 404
