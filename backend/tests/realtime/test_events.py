"""Committed changes, live: matches, ended Duos, and evictions (block, unmatch,
suspension, logout), on one instance and across two."""

from __future__ import annotations

import pytest
from sqlalchemy import update

from app.db.enums import ModerationActionKind
from app.db.models import UserSession
from app.modules.moderation.actions import Operator, act_on_account
from app.modules.realtime import gateway, presence
from app.modules.realtime.protocol import CLOSE_UNAUTHORIZED
from tests.auth.conftest import AuthHarness
from tests.conftest import make_settings, running_app
from tests.discovery.conftest import act_as
from tests.duos.conftest import like, matched_pair, new_member
from tests.profiles.conftest import verified_student
from tests.realtime.conftest import connect, deliver, ready, subscribed

OPERATOR = Operator(label="test operator")


async def test_a_like_back_is_heard_by_both(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    a, b = await new_member(auth), await new_member(auth)
    act_as(auth, a.student)
    await like(auth, b.student)
    async with ready(auth.app, a.student.cookies) as alice:
        act_as(auth, b.student)
        result = await like(auth, a.student)
        await deliver(auth)
        heard = await alice.next("match:new")
        assert heard["duoId"] == result["matchId"]
        assert set(heard) == {"type", "duoId", "at"}


async def test_a_block_ends_the_duo_live_for_both_and_says_no_more(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        for socket in (alice, bob):
            await socket.send(type="duo:join", duoId=pair.duo_id)
            await socket.next("duo:joined")
        act_as(auth, pair.b.student)
        blocked = await auth.client.post("/v1/blocks", json={"profileId": pair.a.student.public_id})
        assert blocked.status_code == 204
        await deliver(auth)
        for socket in (alice, bob):
            ended = await socket.next("duo:ended")
            assert set(ended) == {"type", "duoId", "at"}  # never why
        # The room is gone: nothing more passes between them.
        await alice.send(type="room:enter", duoId=pair.duo_id, room="music")
        assert (await alice.next("error"))["code"] == "duo_not_joined"
        await bob.silent("presence:update")
        await alice.send(type="duo:join", duoId=pair.duo_id)
        assert (await alice.next("error"))["code"] == "duo_ended"


async def test_unmatching_ends_the_duo_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        act_as(auth, pair.a.student)
        await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")
        await deliver(auth)
        assert (await bob.next("duo:ended"))["duoId"] == pair.duo_id


async def test_a_suspension_closes_the_students_connections(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        await bob.presence(pair.duo_id)  # Alice is online
        await act_on_account(
            auth.db,
            email=pair.a.email,
            action=ModerationActionKind.SUSPEND,
            reason="Looking into reports.",
            operator=OPERATOR,
        )
        await deliver(auth)
        await alice.next("session:revoked")
        assert await alice.closed() == CLOSE_UNAUTHORIZED
        assert (await bob.presence(pair.duo_id))["state"] == "offline"
        async with connect(auth.app, pair.a.student.cookies) as again:
            assert await again.closed() == CLOSE_UNAUTHORIZED  # and can't come back


async def test_logging_out_closes_that_browsers_connection_only(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    member = await new_member(auth)
    phone = member.student.cookies
    auth.client.cookies.clear()
    await auth.sign_in(member.email)  # a second browser
    laptop = auth.client.cookies
    async with ready(auth.app, phone) as on_phone, ready(auth.app, laptop) as on_laptop:
        auth.client.cookies = laptop
        assert (await auth.client.post("/v1/auth/logout")).status_code == 204
        await deliver(auth)
        await on_laptop.next("session:revoked")
        assert await on_laptop.closed() == CLOSE_UNAUTHORIZED
        await on_phone.send(type="ping")
        assert (await on_phone.next("pong"))["type"] == "pong"


async def test_a_revoked_session_is_noticed_without_the_outbox(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(gateway, "REFRESH_SECONDS", 0.1)
    monkeypatch.setattr(gateway, "REVALIDATE_SECONDS", 0.0)
    member = await new_member(auth)
    async with ready(auth.app, member.student.cookies) as socket:
        await auth.db.execute(
            update(UserSession)
            .where(UserSession.user_id == member.student.user_id)
            .values(revoked_at=UserSession.created_at)
        )
        await auth.db.commit()
        await socket.next("session:revoked")
        assert await socket.closed() == CLOSE_UNAUTHORIZED


async def test_events_and_presence_cross_between_instances(auth: AuthHarness) -> None:
    """Alice on one API instance, Bob on another; they share Valkey and the database."""
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with running_app(make_settings()) as (other_app, _client):
        await subscribed(other_app)
        async with (
            ready(auth.app, pair.a.student.cookies) as alice,
            ready(other_app, pair.b.student.cookies) as bob,
        ):
            await bob.send(type="duo:join", duoId=pair.duo_id)
            await bob.next("duo:joined")
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            await alice.send(type="duo:join", duoId=pair.duo_id)
            await alice.next("duo:joined")
            await alice.send(type="room:enter", duoId=pair.duo_id, room="games")
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("in_activity", "games")
            # An event delivered by one instance's outbox reaches the other's sockets.
            act_as(auth, pair.a.student)
            await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")
            await deliver(auth)
            assert (await bob.next("duo:ended"))["duoId"] == pair.duo_id


async def test_presence_of_a_vanished_instance_expires(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A connection whose instance died (no refresh) stops counting after its TTL."""
    import uuid

    store = presence.PresenceStore(auth.app.state.redis.client)
    user, duo = uuid.uuid4(), uuid.uuid4()
    await store.put(user, "dead", presence.ConnectionPresence(visible=True))
    assert (await store.of(user, duo)).state == "online"
    await auth.app.state.redis.client.delete(f"rt:presence:{user}:dead")  # the TTL ran out
    assert (await store.of(user, duo)).state == "offline"
    members = await auth.app.state.redis.client.smembers(f"rt:presence:{user}")
    assert members == set()  # the stale entry was tidied away


async def test_a_lost_subscription_tells_everyone_to_read_again(auth: AuthHarness) -> None:
    """Valkey pub/sub keeps nothing, so whatever is published while an instance
    is unsubscribed is gone and the outbox has already marked it delivered. The
    connection stays open through all of that, so the app would otherwise sit
    there looking fine and quietly miss things. Re-subscribing sends `ready`
    again, which is what the app already treats as "read everything again"."""
    await verified_student(auth)
    async with ready(auth.app, auth.client.cookies) as socket:
        hub = auth.app.state.realtime
        # The listener saw the connection drop and has just got it back.
        hub._resync()
        assert (await socket.next("ready"))["type"] == "ready"
