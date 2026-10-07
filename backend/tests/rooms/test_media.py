"""Shared playback: commands from both members apply one at a time, the highest
version is the newest, and a member arriving late finds the right position."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import update

from app.db.enums import MediaKind
from app.db.models import DuoMediaState
from app.modules.rooms.catalogue import CATALOGUE
from tests.activities.conftest import answered, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair, new_member
from tests.rooms.conftest import command, commanded, rooms_of


def now_position(state: dict[str, Any]) -> int:
    """Where a member's app places the playback now (it compares the server's clock)."""
    if not state["playing"]:
        return int(state["positionMs"])
    server_now = datetime.fromisoformat(state["serverTime"])
    effective = datetime.fromisoformat(state["effectiveAt"])
    return int(state["positionMs"] + (server_now - effective).total_seconds() * 1000)


async def test_play_pause_and_seek_from_both_sides_converge(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        start_state = (await rooms_of(alice, pair.duo_id))["media"]["music"]
        played = (await commanded(alice, pair.duo_id, "music", "play", positionMs=0))["music"]
        assert played["playing"] is True
        assert played["updatedBy"] == "me"
        paused = (await commanded(bob, pair.duo_id, "music", "pause", positionMs=30_000))["music"]
        assert (paused["playing"], paused["positionMs"], paused["updatedBy"]) == (
            False,
            30_000,
            "me",
        )
        sought = (await commanded(alice, pair.duo_id, "music", "seek", positionMs=60_000))["music"]
        assert (sought["playing"], sought["positionMs"]) == (False, 60_000)
        assert start_state["version"] < played["version"] < paused["version"] < sought["version"]
        seen = [
            (await client.get(f"/v1/duos/{pair.duo_id}/media")).json()["music"]
            for client in (alice, bob)
        ]
    assert {key: seen[0][key] for key in ("itemId", "playing", "positionMs", "version")} == {
        key: seen[1][key] for key in ("itemId", "playing", "positionMs", "version")
    }
    assert (seen[0]["updatedBy"], seen[1]["updatedBy"]) == ("me", "them")


async def test_commands_at_the_same_moment_apply_one_after_the_other(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        before = (await rooms_of(alice, pair.duo_id))["media"]["music"]["version"]
        results = await asyncio.gather(
            commanded(alice, pair.duo_id, "music", "play", positionMs=1_000),
            commanded(bob, pair.duo_id, "music", "pause", positionMs=2_000),
        )
        versions = sorted(result["music"]["version"] for result in results)
        assert versions == [before + 1, before + 2]
        final = (await bob.get(f"/v1/duos/{pair.duo_id}/media")).json()["music"]
    # The later command (the higher version) is what both see now.
    newest = max(results, key=lambda result: result["music"]["version"])["music"]
    assert (final["playing"], final["positionMs"]) == (newest["playing"], newest["positionMs"])


async def test_a_late_joiner_lands_at_the_right_position(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await commanded(alice, pair.duo_id, "music", "play", positionMs=10_000)
        # It has been playing for 20 seconds by the time Bob opens the room.
        await auth.db.execute(
            update(DuoMediaState)
            .where(DuoMediaState.media == MediaKind.MUSIC)
            .values(effective_at=datetime.now(UTC) - timedelta(seconds=20))
        )
        await auth.db.commit()
        state = (await bob.get(f"/v1/duos/{pair.duo_id}/media")).json()["music"]
        assert state["playing"] is True
        assert 29_500 <= now_position(state) <= 31_500
        # Pausing without a position stops where the server says it is now.
        paused = (await commanded(bob, pair.duo_id, "music", "pause"))["music"]
        assert 29_500 <= paused["positionMs"] <= 31_500


async def test_positions_stay_within_the_track(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        rooms = await rooms_of(alice, pair.duo_id)
        first = rooms["queue"][0]
        length = CATALOGUE.tracks[first["trackId"]].duration_ms
        sought = await commanded(alice, pair.duo_id, "music", "seek", positionMs=length + 60_000)
        assert sought["music"]["positionMs"] == length
        missing = await command(alice, pair.duo_id, "music", "seek")
        assert missing.status_code == 422


async def test_next_moves_on_once_when_both_send_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        rooms = await rooms_of(alice, pair.duo_id)
        first, second = rooms["queue"][0]["id"], rooms["queue"][1]["id"]
        await commanded(alice, pair.duo_id, "music", "play", positionMs=0)
        results = await asyncio.gather(
            commanded(alice, pair.duo_id, "music", "next", fromItemId=first),
            commanded(bob, pair.duo_id, "music", "next", fromItemId=first),
        )
        assert {result["music"]["itemId"] for result in results} == {second}
        assert results[0]["music"]["version"] == results[1]["music"]["version"]
        # At the end of the queue: back to the first song, paused.
        last = (await commanded(alice, pair.duo_id, "music", "next", fromItemId=second))["music"]
        assert (last["itemId"], last["playing"], last["positionMs"]) == (first, False, 0)
        selected = (await commanded(bob, pair.duo_id, "music", "select", itemId=second))["music"]
        assert (selected["itemId"], selected["positionMs"]) == (second, 0)


async def test_commands_are_checked(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    other = await matched_pair(auth)
    async with client_of(auth, other.a) as someone:
        foreign_item = (await rooms_of(someone, other.duo_id))["queue"][0]["id"]
    async with client_of(auth, pair.a) as alice:
        await rooms_of(alice, pair.duo_id)
        assert (
            await command(alice, pair.duo_id, "music", "select", itemId=foreign_item)
        ).status_code == 404
        assert (await command(alice, pair.duo_id, "music", "clear")).status_code == 422
        assert (
            await command(alice, pair.duo_id, "movie", "select", itemId=foreign_item)
        ).status_code == 422
        nothing = await command(alice, pair.duo_id, "movie", "play")
        assert (nothing.status_code, nothing.json()["code"]) == (409, "nothing_to_play")
        assert (await command(alice, pair.duo_id, "music", "rewind")).status_code == 422
    outsider = await new_member(auth)
    async with client_of(auth, outsider) as stranger:
        assert (await command(stranger, pair.duo_id, "music", "play")).status_code == 404
        assert (await stranger.get(f"/v1/duos/{pair.duo_id}/media")).status_code == 404


async def test_that_scene_needs_both_watching_the_film_and_keeps_one_moment(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "movie_pick")
        film = run["rounds"][0]["optionIds"][1]
        url = f"/v1/duos/{pair.duo_id}/movie/scene-reactions"
        early = await alice.post(url, json={"movieId": film, "reaction": "good"})
        assert (early.status_code, early.json()["code"]) == (409, "not_watching")
        for client in (alice, bob):
            await answered(client, pair.duo_id, run["id"], "r1", {"type": "movie", "movieId": film})
        await alice.post(
            f"/v1/duos/{pair.duo_id}/activity-runs/{run['id']}/choose", json={"movieId": film}
        )
        mine = (await alice.post(url, json={"movieId": film, "reaction": "good"})).json()
        assert mine["moment"] is None
        both = (await bob.post(url, json={"movieId": film, "reaction": "talk"})).json()
        assert both["moment"]["kind"] == "movie_night"
        assert {(r["from"], r["reaction"]) for r in both["reactions"]} == {
            ("me", "talk"),
            ("them", "good"),
        }
        cleared = (await commanded(bob, pair.duo_id, "movie", "clear"))["movie"]
        assert (cleared["movieId"], cleared["playing"]) == (None, False)
        assert (await bob.post(url, json={"movieId": film, "reaction": "good"})).status_code == 409
