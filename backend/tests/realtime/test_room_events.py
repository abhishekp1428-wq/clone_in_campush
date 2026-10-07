"""The rooms, live: invitations, the queue, reactions and shared playback."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx

from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed
from tests.rooms.conftest import invite, rooms_of


async def settled(client: httpx.AsyncClient, duo_id: str, version: int) -> dict[str, Any]:
    """The music state once a socket command (handled on its own) has gone past ``version``."""
    for _ in range(50):
        state: dict[str, Any] = (await client.get(f"/v1/duos/{duo_id}/media")).json()["music"]
        if state["version"] > version:
            return state
        await asyncio.sleep(0.05)
    raise AssertionError("the command never applied")


async def test_an_invitation_and_its_answer_arrive_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        invitation = (await invite(alice, pair.duo_id, "music")).json()
        await deliver(auth)
        new = await bob_live.next("invitation:new")
        assert new["duoId"] == pair.duo_id
        assert new["invitation"] == {
            **new["invitation"],
            "id": invitation["id"],
            "from": "them",
            "status": "pending",
        }
        assert (await alice_live.next("invitation:new"))["invitation"]["status"] == "sent"

        await bob.post(f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/seen")
        await deliver(auth)
        assert (await alice_live.next("invitation:updated"))["invitation"]["status"] == "pending"
        await bob.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response", json={"accept": True}
        )
        await deliver(auth)
        joined = await alice_live.next("invitation:updated")
        assert joined["invitation"]["status"] == "accepted"


async def test_the_queue_and_reactions_arrive_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        await rooms_of(alice, pair.duo_id)
        await bob.post(f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-chai-2am"})
        await deliver(auth)
        added = await alice_live.next("queue:added")
        assert [(item["trackId"], item["addedBy"]) for item in added["items"]] == [
            ("trk-chai-2am", "them")
        ]

        url = f"/v1/duos/{pair.duo_id}/music/reactions/trk-chai-2am"
        await alice.put(url, json={"emoji": "♥"})
        await bob.put(url, json={"emoji": "🔥"})
        await deliver(auth)
        first = await alice_live.next("track:reaction")
        assert first["trackId"] == "trk-chai-2am"
        loved = await alice_live.next("track:reaction")
        assert {(r["from"], r["emoji"]) for r in loved["reactions"]} == {
            ("me", "♥"),
            ("them", "🔥"),
        }
        assert loved["moment"]["kind"] == "song_loved"


async def test_play_and_pause_over_the_socket_reach_the_other_member(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
    ):
        rooms = await rooms_of(alice, pair.duo_id)
        item = rooms["queue"][0]["id"]
        version = rooms["media"]["music"]["version"]
        # Not joined to the Duo yet: refused.
        await alice_live.send(type="media:command", duoId=pair.duo_id, media="music", action="play")
        refused = await alice_live.next("error")
        assert (refused["code"], refused["command"]) == ("duo_not_joined", "media:command")
        for socket in (alice_live, bob_live):
            await socket.send(type="duo:join", duoId=pair.duo_id)
            await socket.next("duo:joined")

        await alice_live.send(
            type="media:command", duoId=pair.duo_id, media="music", action="play", positionMs=5000
        )
        version = (await settled(alice, pair.duo_id, version))["version"]
        await deliver(auth)
        heard = await bob_live.next("media:state")
        assert heard["state"] == {
            **heard["state"],
            "media": "music",
            "itemId": item,
            "playing": True,
            "positionMs": 5000,
            "updatedBy": "them",
        }
        assert "serverTime" in heard["state"]
        assert (await alice_live.next("media:state"))["state"]["updatedBy"] == "me"

        await bob_live.send(
            type="media:command", duoId=pair.duo_id, media="music", action="pause", positionMs=9000
        )
        await settled(alice, pair.duo_id, version)
        await deliver(auth)
        paused = await alice_live.next("media:state")
        assert (paused["state"]["playing"], paused["state"]["positionMs"]) == (False, 9000)
        assert paused["state"]["version"] > heard["state"]["version"]

        # A bad command is told to the sender only.
        await bob_live.send(type="media:command", duoId=pair.duo_id, media="movie", action="play")
        assert (await bob_live.next("error"))["code"] == "nothing_to_play"
        await alice_live.silent("media:state")
