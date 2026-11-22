"""Joining a Duo's room, and presence between its two members."""

from __future__ import annotations

import uuid

from tests.auth.conftest import AuthHarness
from tests.duos.conftest import matched_pair, new_member
from tests.realtime.conftest import ready, subscribed


async def test_only_members_join_an_open_duo(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    async with ready(auth.app, outsider.student.cookies) as socket:
        await socket.send(type="duo:join", duoId=pair.duo_id)
        refused = await socket.next("error", "duo:joined")
        assert refused["type"] == "error"
        assert refused["code"] == "duo_not_found"
        await socket.send(type="duo:join", duoId=str(uuid.uuid4()))
        assert (await socket.next("error"))["code"] == "duo_not_found"
        # Entering a room of a Duo it never joined is refused too.
        await socket.send(type="room:enter", duoId=pair.duo_id, room="music")
        assert (await socket.next("error"))["code"] == "duo_not_joined"
    async with ready(auth.app, pair.a.student.cookies) as socket:
        await socket.send(type="duo:join", duoId=pair.duo_id)
        joined = await socket.next("duo:joined", "error")
        assert joined == {**joined, "type": "duo:joined", "duoId": pair.duo_id, "version": 1}
        # With it, the other member's presence now: B isn't connected.
        now = await socket.presence(pair.duo_id)
        assert (now["state"], now["room"]) == ("offline", None)


async def test_each_member_sees_where_the_other_is(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        assert (await bob.presence(pair.duo_id))["state"] == "offline"

        async with ready(auth.app, pair.a.student.cookies) as alice:
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            await alice.send(type="duo:join", duoId=pair.duo_id)
            await alice.next("duo:joined")
            assert (await alice.presence(pair.duo_id))["state"] == "online"  # Bob, now

            await alice.send(type="room:enter", duoId=pair.duo_id, room="music")
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("in_activity", "music")
            await alice.send(type="room:leave", duoId=pair.duo_id, room="music")
            assert (await bob.presence(pair.duo_id))["state"] == "online"

            await alice.send(type="visibility", visible=False)
            assert (await bob.presence(pair.duo_id))["state"] == "away"
            await alice.send(type="visibility", visible=True)
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            # Nobody is told about themselves.
            await alice.silent("presence:update")
        update = await bob.presence(pair.duo_id)
        assert update["state"] == "offline"
        assert set(update) == {
            "type",
            "duoId",
            "state",
            "room",
            "activity",
            "at",
        }  # no ids, no names


async def test_presence_counts_every_open_app(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        await bob.presence(pair.duo_id)
        async with ready(auth.app, pair.a.student.cookies) as phone:
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            await phone.send(type="visibility", visible=False)
            assert (await bob.presence(pair.duo_id))["state"] == "away"
            async with ready(auth.app, pair.a.student.cookies):  # a laptop, in front of them
                assert (await bob.presence(pair.duo_id))["state"] == "online"
            # The laptop closed: back to the phone in the background.
            assert (await bob.presence(pair.duo_id))["state"] == "away"


async def test_leaving_the_app_from_inside_a_room_reads_as_away(auth: AuthHarness) -> None:
    """C1: being in a room outranked being in the background, so a partner who
    put their phone away from the Games Room still showed as playing."""
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        await bob.presence(pair.duo_id)
        async with ready(auth.app, pair.a.student.cookies) as alice:
            await bob.presence(pair.duo_id)
            await alice.send(type="duo:join", duoId=pair.duo_id)
            await alice.next("duo:joined")
            await alice.send(type="room:enter", duoId=pair.duo_id, room="games")
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("in_activity", "games")

            await alice.send(type="visibility", visible=False)
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("away", None)
            await alice.send(type="visibility", visible=True)
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("in_activity", "games")
