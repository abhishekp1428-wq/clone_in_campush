"""The After dark switch (spec decisions 5 and 8): each member's own, shown to the
other as a quiet hint, and on for the Duo only while both have switched it on."""

from __future__ import annotations

import time
import types
import uuid

import pytest
from sqlalchemy import select

from app.core import rate_limit
from app.core.rate_limit import Limit
from app.db.models import OutboxEvent
from app.modules.duos import after_dark
from app.modules.duos import service as duo_service
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import act_as, make_student, post_photo
from tests.duos.conftest import as_member, get_duo, like, matched_pair
from tests.realtime.conftest import deliver, ready, subscribed


async def switch(auth: AuthHarness, duo_id: str, on: bool) -> dict[str, bool]:
    response = await auth.client.put(f"/v1/duos/{duo_id}/after-dark", json={"on": on})
    assert response.status_code == 200, response.text
    body: dict[str, bool] = response.json()
    return body


async def test_a_new_duo_has_after_dark_off_for_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    for member in (pair.a, pair.b):
        as_member(auth, member)
        snapshot = (await get_duo(auth, pair.duo_id)).json()
        assert snapshot["afterDark"] == {"mine": False, "theirs": False}


async def test_a_duo_made_again_after_an_unblock_starts_with_after_dark_off(
    auth: AuthHarness,
) -> None:
    """Consent given now, not carried over a block: both switches are off again, and the
    old After dark runs stay hidden until both switch it on in the new Duo."""
    pair = await matched_pair(auth)
    for member in (pair.a, pair.b):
        as_member(auth, member)
        await switch(auth, pair.duo_id, True)
    run = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/activity-runs", json={"kind": "truth_or_dare"}
    )
    assert run.status_code == 201, run.text
    as_member(auth, pair.a)
    await auth.client.post("/v1/blocks", json={"profileId": pair.b.student.public_id})
    await auth.client.delete(f"/v1/blocks/{pair.b.student.public_id}")
    assert (await like(auth, pair.b.student))["matchId"] == pair.duo_id
    for member in (pair.a, pair.b):
        as_member(auth, member)
        assert (await get_duo(auth, pair.duo_id)).json()["afterDark"] == {
            "mine": False,
            "theirs": False,
        }
        runs = (await auth.client.get(f"/v1/duos/{pair.duo_id}/activity-runs")).json()
        assert [item["kind"] for item in runs["items"]] == []
    assert await after_dark.both_on(auth.db, uuid.UUID(pair.duo_id)) is False


async def test_a_chat_request_accepted_in_an_active_duo_leaves_its_switches_alone(
    auth: AuthHarness,
) -> None:
    """Asked to talk after a Campus game, then matched by likes before the ask was
    answered: saying yes opens nothing new, so nobody's After dark (or mute) is reset."""
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    player = await make_student(auth, name="Meera Joshi")
    invited = await auth.client.post("/v1/campus/games/invites", json={"postId": post["id"]})
    assert invited.status_code == 201, invited.text
    act_as(auth, author)
    accepted = await auth.client.post(f"/v1/campus/games/invites/{invited.json()['id']}/accept")
    assert accepted.status_code == 200, accepted.text
    act_as(auth, player)
    asked = await auth.client.post(
        "/v1/chat-requests", json={"gameId": accepted.json()["id"], "text": "chai sometime?"}
    )
    assert asked.status_code == 201, asked.text
    # They match by likes before the ask is answered.
    assert (await like(auth, author))["outcome"] == "liked"
    act_as(auth, author)
    duo_id = (await like(auth, player))["matchId"]
    assert duo_id
    for student in (author, player):
        act_as(auth, student)
        await switch(auth, duo_id, True)
    muted = await auth.client.patch(f"/v1/duos/{duo_id}/member-settings", json={"muted": True})
    assert muted.status_code == 200, muted.text

    act_as(auth, author)
    [request] = (await auth.client.get("/v1/chat-requests")).json()["items"]
    yes = await auth.client.post(f"/v1/chat-requests/{request['id']}", json={"accept": True})
    assert yes.status_code == 200, yes.text
    assert yes.json()["duoId"] == duo_id

    for student in (author, player):
        act_as(auth, student)
        snapshot = (await get_duo(auth, duo_id)).json()
        assert snapshot["afterDark"] == {"mine": True, "theirs": True}
    assert snapshot["me"]["muted"] is True  # the player's own mute, as they left it
    assert await after_dark.both_on(auth.db, uuid.UUID(duo_id)) is True


async def test_switching_on_shows_mine_to_me_and_theirs_to_them(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    assert await switch(auth, pair.duo_id, True) == {"mine": True, "theirs": False}
    assert (await get_duo(auth, pair.duo_id)).json()["afterDark"] == {
        "mine": True,
        "theirs": False,
    }
    as_member(auth, pair.b)
    assert (await get_duo(auth, pair.duo_id)).json()["afterDark"] == {
        "mine": False,
        "theirs": True,
    }


async def test_both_on_only_when_both_switched_it_on(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)

    async def both() -> bool:
        return await after_dark.both_on(auth.db, match_id)

    assert await both() is False
    as_member(auth, pair.a)
    await switch(auth, pair.duo_id, True)
    assert await both() is False
    as_member(auth, pair.b)
    await switch(auth, pair.duo_id, True)
    assert await both() is True
    assert await after_dark.both_on_many(auth.db, [match_id, uuid.uuid4()]) == {match_id}
    as_member(auth, pair.a)
    await switch(auth, pair.duo_id, False)
    assert await both() is False
    assert await after_dark.both_on_many(auth.db, [match_id]) == set()


async def test_switching_changes_the_duos_version(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    before = (await get_duo(auth, pair.duo_id)).json()["version"]
    await switch(auth, pair.duo_id, True)
    after = (await get_duo(auth, pair.duo_id)).json()["version"]
    assert after == before + 1
    await switch(auth, pair.duo_id, True)  # no change, no new version
    assert (await get_duo(auth, pair.duo_id)).json()["version"] == after


async def test_switching_tells_both_phones(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
    ):
        as_member(auth, pair.a)
        await switch(auth, pair.duo_id, True)
        rows = (
            await auth.db.scalars(
                select(OutboxEvent).where(OutboxEvent.topic == after_dark.DUO_AFTER_DARK)
            )
        ).all()
        assert [row.payload for row in rows] == [{"duoId": pair.duo_id}]  # ids only
        await deliver(auth)
        for live in (alice_live, bob_live):
            heard = await live.next("duo:after-dark")
            assert set(heard) == {"type", "duoId", "at"}
            assert heard["duoId"] == pair.duo_id


async def test_only_a_member_can_switch(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    other = await matched_pair(auth)
    as_member(auth, other.a)
    response = await auth.client.put(f"/v1/duos/{pair.duo_id}/after-dark", json={"on": True})
    assert response.status_code == 404
    assert response.json()["code"] == "duo_not_found"
    as_member(auth, pair.a)
    assert (await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")).status_code == 204
    ended = await auth.client.put(f"/v1/duos/{pair.duo_id}/after-dark", json={"on": True})
    assert ended.status_code == 410


@pytest.mark.parametrize("body", [{}, {"on": "yes"}, {"on": None}, {"on": True, "theirs": True}])
async def test_the_body_is_only_on(auth: AuthHarness, body: dict[str, object]) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    response = await auth.client.put(f"/v1/duos/{pair.duo_id}/after-dark", json=body)
    assert response.status_code == 422


async def test_the_switch_is_rate_limited(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    monkeypatch.setattr(duo_service, "AFTER_DARK_LIMIT", Limit("duo-after-dark", 1, 60))
    await switch(auth, pair.duo_id, True)
    limited = await auth.client.put(f"/v1/duos/{pair.duo_id}/after-dark", json={"on": False})
    assert limited.status_code == 429


async def test_flipping_the_switch_is_held_to_ten_a_minute(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Each change tells the other phone: flipping it every second would flood them."""
    assert Limit("duo-after-dark", max_hits=10, window_seconds=60) == duo_service.AFTER_DARK_LIMIT
    # The limiter's windows are fixed and start on the minute: eleven calls that
    # crossed one would start counting again. Its clock is held at the start of a
    # minute, so every call lands in the same window.
    frozen = int(time.time()) // 60 * 60
    monkeypatch.setattr(rate_limit, "time", types.SimpleNamespace(time=lambda: frozen))
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    for flip in range(10):
        await switch(auth, pair.duo_id, flip % 2 == 0)
    limited = await auth.client.put(f"/v1/duos/{pair.duo_id}/after-dark", json={"on": True})
    assert limited.status_code == 429
    assert limited.json()["code"] == "rate_limited"
    # Mute is its own setting, with its own allowance.
    muted = await auth.client.patch(f"/v1/duos/{pair.duo_id}/member-settings", json={"muted": True})
    assert muted.status_code == 200
