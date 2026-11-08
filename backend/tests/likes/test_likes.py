"""Liking: retries, who can be liked, repeat likes, matches and unmatching."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from sqlalchemy import func, select

from app.db.enums import MatchStatus
from app.db.models import Like, Match, QuotaPeriod
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import (
    Student,
    act_as,
    make_student,
    other_campus_student,
    suspend,
)
from tests.likes.conftest import like, likeable, liked, quota
from tests.profiles.conftest import verified_student


async def used(auth: AuthHarness) -> int:
    return int((await quota(auth))["used"])


async def test_liking_needs_a_verified_student_with_a_profile(auth: AuthHarness) -> None:
    target = await likeable(auth)
    assert (await like(auth, target)).status_code == 401
    await auth.sign_in(f"student-{uuid.uuid4().hex[:8]}@example.edu")
    assert (await like(auth, target)).status_code == 403  # no live check
    auth.client.cookies.clear()
    await verified_student(auth)
    response = await like(auth, target)
    assert (response.status_code, response.json()["code"]) == (403, "profile_required")
    assert (await auth.client.get("/v1/me/like-quota")).status_code == 200


async def test_a_retry_never_spends_twice(auth: AuthHarness) -> None:
    await make_student(auth)
    target = await likeable(auth)
    key = "like-" + uuid.uuid4().hex
    first = await liked(auth, target, key)
    again = await liked(auth, target, key)
    assert again == first
    assert await used(auth) == 1
    # Two copies of the same request racing each other still count once.
    other = await likeable(auth)
    shared = "race-" + uuid.uuid4().hex
    racing = await asyncio.gather(like(auth, other, shared), like(auth, other, shared))
    assert [r.status_code for r in racing] == [200, 200]
    assert racing[0].json() == racing[1].json()
    assert await used(auth) == 2


async def test_idempotency_keys_are_required_and_bound_to_the_request(auth: AuthHarness) -> None:
    await make_student(auth)
    a, b = await likeable(auth), await likeable(auth)
    missing = await auth.client.post("/v1/likes", json={"profileId": a.public_id})
    assert (missing.status_code, missing.json()["code"]) == (400, "idempotency_key_required")
    short = await like(auth, a, "abc")
    assert short.json()["code"] == "idempotency_key_invalid"
    key = "key-" + uuid.uuid4().hex
    assert (await like(auth, a, key)).status_code == 200
    reused = await like(auth, b, key)
    assert (reused.status_code, reused.json()["code"]) == (422, "idempotency_key_reused")
    assert await used(auth) == 1


async def test_liking_someone_again_costs_nothing(auth: AuthHarness) -> None:
    await make_student(auth)
    target = await likeable(auth)
    assert (await liked(auth, target))["outcome"] == "liked"
    assert (await liked(auth, target))["outcome"] == "liked"  # a new key, the same person
    assert await used(auth) == 1


async def test_only_people_you_can_see_can_be_liked(auth: AuthHarness) -> None:
    elsewhere = await other_campus_student(auth)
    suspended = await likeable(auth)
    blocker = await make_student(auth)
    blocked = await likeable(auth)
    viewer = await make_student(auth)
    act_as(auth, blocker)
    await auth.client.post("/v1/blocks", json={"profileId": viewer.public_id})
    act_as(auth, viewer)
    await auth.client.post("/v1/blocks", json={"profileId": blocked.public_id})
    await suspend(auth, suspended)  # type: ignore[arg-type]
    for target in (
        elsewhere.public_id,
        suspended.public_id,
        blocker.public_id,
        blocked.public_id,
        viewer.public_id,
        str(uuid.uuid4()),
    ):
        response = await like(auth, target)
        assert (response.status_code, response.json()["code"]) == (404, "profile_not_found")
    assert await used(auth) == 0


async def test_a_passed_person_needs_the_pass_undone_first(auth: AuthHarness) -> None:
    await make_student(auth)
    target = await likeable(auth)
    await auth.client.post("/v1/discovery/passes", json={"profileId": target.public_id})
    response = await like(auth, target)
    assert (response.status_code, response.json()["code"]) == (409, "already_passed")
    assert (await auth.client.delete("/v1/discovery/passes/last")).status_code == 200
    assert (await liked(auth, target))["outcome"] == "liked"


async def test_a_like_ends_the_chance_to_undo_a_pass(auth: AuthHarness) -> None:
    await make_student(auth)
    passed, other = await likeable(auth), await likeable(auth)
    await auth.client.post("/v1/discovery/passes", json={"profileId": passed.public_id})
    await liked(auth, other)
    undo = await auth.client.delete("/v1/discovery/passes/last")
    assert (undo.status_code, undo.json()["code"]) == (409, "nothing_to_undo")


async def test_a_mutual_like_is_a_match(auth: AuthHarness) -> None:
    alice = await make_student(auth)
    bob = await make_student(auth)
    first = await liked(auth, alice.public_id)  # Bob likes Alice
    assert (first["outcome"], first["matchId"]) == ("liked", None)

    act_as(auth, alice)
    received = (await auth.client.get("/v1/likes/received")).json()["items"]
    assert [item["profile"]["id"] for item in received] == [bob.public_id]
    second = await liked(auth, bob.public_id)
    assert second["outcome"] == "matched"
    match_id = second["matchId"]
    assert (await auth.client.get("/v1/likes/received")).json()["items"] == []
    assert await auth.db.scalar(select(func.count()).select_from(Match)) == 1
    # Liking back cost Alice nothing (Bob had already said yes), and a repeat
    # like reports the same match and costs nothing either.
    assert second["quota"]["used"] == 0
    again = await liked(auth, bob.public_id)
    assert (again["outcome"], again["matchId"]) == ("matched", match_id)
    assert again["quota"]["used"] == 0

    for student, other in ((alice, bob), (bob, alice)):
        act_as(auth, student)
        items = (await auth.client.get("/v1/matches")).json()["items"]
        assert [(i["matchId"], i["card"]["profile"]["id"]) for i in items] == [
            (match_id, other.public_id)
        ]
        assert items[0]["card"]["signals"]  # the same shared context


@asynccontextmanager
async def signed_in_as(auth: AuthHarness, student: Student) -> AsyncIterator[httpx.AsyncClient]:
    """A second browser: its own client (and cookies) on the same running app."""
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=auth.app),
        base_url=str(auth.client.base_url),
        headers=dict(auth.client.headers),
        cookies=httpx.Cookies(student.cookies),
    ) as client:
        yield client


async def test_liking_each_other_at_the_same_moment_is_one_match(auth: AuthHarness) -> None:
    for _ in range(3):
        alice = await make_student(auth)
        bob = await make_student(auth)
        async with signed_in_as(auth, alice) as as_alice, signed_in_as(auth, bob) as as_bob:
            responses = await asyncio.gather(
                as_alice.post(
                    "/v1/likes",
                    json={"profileId": bob.public_id},
                    headers={"Idempotency-Key": uuid.uuid4().hex},
                ),
                as_bob.post(
                    "/v1/likes",
                    json={"profileId": alice.public_id},
                    headers={"Idempotency-Key": uuid.uuid4().hex},
                ),
            )
        assert [r.status_code for r in responses] == [200, 200], [r.text for r in responses]
        # Whoever the server took second saw the first like and made the match.
        assert sorted(r.json()["outcome"] for r in responses) == ["liked", "matched"]
        pair = sorted((alice.user_id, bob.user_id))
        matches = await auth.db.scalar(
            select(func.count())
            .select_from(Match)
            .where(Match.user_low_id == pair[0], Match.user_high_id == pair[1])
        )
        assert matches == 1


async def test_unmatching_ends_it_for_both(auth: AuthHarness) -> None:
    alice = await make_student(auth)
    bob = await make_student(auth)
    await liked(auth, alice.public_id)
    act_as(auth, alice)
    match_id = (await liked(auth, bob.public_id))["matchId"]
    outsider = await make_student(auth)
    assert (await auth.client.post(f"/v1/matches/{match_id}/unmatch")).status_code == 404
    act_as(auth, bob)
    assert (await auth.client.post(f"/v1/matches/{match_id}/unmatch")).status_code == 204
    assert (await auth.client.post(f"/v1/matches/{match_id}/unmatch")).status_code == 204
    act_as(auth, alice)
    assert (await auth.client.get("/v1/matches")).json()["items"] == []
    assert outsider.public_id  # never part of it
    match = await auth.db.scalar(select(Match))
    assert match is not None
    assert match.status is MatchStatus.ENDED


async def test_nothing_is_saved_without_likes_left(auth: AuthHarness) -> None:
    student = await make_student(auth)
    for _ in range(7):
        await liked(auth, await likeable(auth))
    target = await likeable(auth)
    refused = await liked(auth, target)
    assert refused["outcome"] == "no_likes"
    saved = await auth.db.scalar(
        select(func.count())
        .select_from(Like)
        .where(Like.from_user_id == student.user_id, Like.to_user_id == target.user_id)
    )
    assert saved == 0
    periods = (
        await auth.db.scalars(select(QuotaPeriod).where(QuotaPeriod.user_id == student.user_id))
    ).all()
    assert [(p.used, p.allowance) for p in periods] == [(5, 5)]
