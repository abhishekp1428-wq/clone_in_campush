"""The shared music queue, track reactions and the "song loved" moment, and what
Song Swap and the movie pick change in the rooms."""

from __future__ import annotations

import asyncio

from sqlalchemy import func, select

from app.db.models import DuoMoment, DuoQueueItem
from app.modules.rooms.catalogue import CATALOGUE
from tests.activities.conftest import answered, reveal, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.rooms.conftest import rooms_of


async def test_a_new_duo_starts_with_the_starter_songs_once(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        both = await asyncio.gather(rooms_of(alice, pair.duo_id), rooms_of(bob, pair.duo_id))
    for seen in both:
        assert [item["trackId"] for item in seen["queue"]] == list(CATALOGUE.starter_queue)
        assert all(item["addedBy"] is None for item in seen["queue"])
        assert seen["media"]["music"]["itemId"] == seen["queue"][0]["id"]
        assert seen["media"]["music"]["playing"] is False
    count = await auth.db.scalar(select(func.count()).select_from(DuoQueueItem))
    assert count == len(CATALOGUE.starter_queue)


async def test_songs_join_the_queue_once_in_order(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        added = await asyncio.gather(
            alice.post(f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-chai-2am"}),
            bob.post(f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-long-walk"}),
        )
        assert [response.status_code for response in added] == [201, 201]
        again = await bob.post(
            f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-chai-2am"}
        )
        assert again.status_code == 200
        assert again.json()["addedBy"] == "them"
        unknown = await bob.post(
            f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-nope"}
        )
        assert unknown.status_code == 422
        queue = (await rooms_of(alice, pair.duo_id))["queue"]
    tracks = [item["trackId"] for item in queue]
    assert tracks[: len(CATALOGUE.starter_queue)] == list(CATALOGUE.starter_queue)
    assert sorted(tracks[len(CATALOGUE.starter_queue) :]) == ["trk-chai-2am", "trk-long-walk"]
    assert queue[0]["track"]["title"] == CATALOGUE.tracks[queue[0]["trackId"]].title


async def test_both_loving_a_song_keeps_one_moment(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    track = "trk-midnight-drive"
    url = f"/v1/duos/{pair.duo_id}/music/reactions/{track}"
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        mine = (await alice.put(url, json={"emoji": "♥"})).json()
        assert mine["reactions"] == [{**mine["reactions"][0], "from": "me", "emoji": "♥"}]
        assert mine["moment"] is None
        replaced = (await alice.put(url, json={"emoji": "🔥"})).json()
        assert [r["emoji"] for r in replaced["reactions"]] == ["🔥"]
        both = (await bob.put(url, json={"emoji": "✨"})).json()
        assert both["moment"]["kind"] == "song_loved"
        assert {(r["from"], r["emoji"]) for r in both["reactions"]} == {
            ("me", "✨"),
            ("them", "🔥"),
        }
        # Taking a reaction back, and reacting again, keeps the one moment.
        await bob.put(url, json={"emoji": None})
        again = (await bob.put(url, json={"emoji": "😂"})).json()
        assert again["moment"]["id"] == both["moment"]["id"]
        assert (await alice.put(url, json={"emoji": "🙂"})).status_code == 422
    moments = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.source_key == f"song:{track}")
    )
    assert moments == 1


async def test_a_song_swap_adds_both_songs_to_the_shared_queue(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "song_swap")
        await answered(
            alice, pair.duo_id, run["id"], "pick", {"type": "track", "trackId": "trk-orion-roof"}
        )
        await answered(
            bob, pair.duo_id, run["id"], "pick", {"type": "track", "trackId": "trk-fest-lights"}
        )
        assert (await reveal(bob, pair.duo_id, run["id"])).status_code == 200
        queue = (await rooms_of(alice, pair.duo_id))["queue"]
    added = {item["trackId"]: item["addedBy"] for item in queue}
    assert added["trk-orion-roof"] == "me"
    assert added["trk-fest-lights"] == "them"


async def test_choosing_a_film_cues_it_in_the_movie_room_for_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "movie_pick")
        film = run["rounds"][0]["optionIds"][0]
        for client in (alice, bob):
            await answered(client, pair.duo_id, run["id"], "r1", {"type": "movie", "movieId": film})
        chosen = await bob.post(
            f"/v1/duos/{pair.duo_id}/activity-runs/{run['id']}/choose", json={"movieId": film}
        )
        assert chosen.status_code == 200
        movie = (await rooms_of(alice, pair.duo_id))["media"]["movie"]
    assert movie == {
        **movie,
        "movieId": film,
        "playing": False,
        "positionMs": 0,
        "updatedBy": "them",
    }
