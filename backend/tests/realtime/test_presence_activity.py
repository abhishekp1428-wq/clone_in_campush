"""Presence says which game the other member is in."""

from __future__ import annotations

import pytest

from app.db.enums import ActivityKind
from app.modules.rooms.invitations import ACTIVITY_ROOM
from tests.auth.conftest import AuthHarness
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import ready, subscribed


async def test_room_enter_with_activity_reaches_partner(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        await bob.presence(pair.duo_id)
        async with ready(auth.app, pair.a.student.cookies) as alice:
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            await alice.send(type="duo:join", duoId=pair.duo_id)
            await alice.next("duo:joined")

            await alice.send(
                type="room:enter", duoId=pair.duo_id, room="games", activity="book_cricket"
            )
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"]) == ("in_activity", "games")
            assert update["activity"] == "book_cricket"

            # Entering a room without a game clears it.
            await alice.send(type="room:enter", duoId=pair.duo_id, room="games")
            assert (await bob.presence(pair.duo_id))["activity"] is None

            await alice.send(
                type="room:enter", duoId=pair.duo_id, room="games", activity="book_cricket"
            )
            assert (await bob.presence(pair.duo_id))["activity"] == "book_cricket"
            await alice.send(type="room:leave", duoId=pair.duo_id, room="games")
            left = await bob.presence(pair.duo_id)
            assert (left["state"], left["activity"]) == ("online", None)

            await alice.send(
                type="room:enter", duoId=pair.duo_id, room="games", activity="book_cricket"
            )
            await bob.presence(pair.duo_id)
            await alice.send(type="duo:leave", duoId=pair.duo_id)
            assert (await bob.presence(pair.duo_id))["activity"] is None
        assert (await bob.presence(pair.duo_id))["activity"] is None


async def test_unknown_activity_is_a_protocol_violation(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await alice.send(type="duo:join", duoId=pair.duo_id)
        await alice.next("duo:joined")
        await alice.send(type="room:enter", duoId=pair.duo_id, room="games", activity="nope")
        assert await alice.closed() == 1008


async def test_a_game_from_another_room_is_a_protocol_violation(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.b.student.cookies) as bob:
        await bob.send(type="duo:join", duoId=pair.duo_id)
        await bob.next("duo:joined")
        await bob.presence(pair.duo_id)
        async with ready(auth.app, pair.a.student.cookies) as alice:
            assert (await bob.presence(pair.duo_id))["state"] == "online"
            await alice.send(type="duo:join", duoId=pair.duo_id)
            await alice.next("duo:joined")
            # A game in its own room is fine, whichever room that is.
            await alice.send(
                type="room:enter", duoId=pair.duo_id, room="music", activity="song_swap"
            )
            update = await bob.presence(pair.duo_id)
            assert (update["state"], update["room"], update["activity"]) == (
                "in_activity",
                "music",
                "song_swap",
            )
            # Book Cricket is in the Games Room, so it can't be played in the Music Room.
            await alice.send(
                type="room:enter", duoId=pair.duo_id, room="music", activity="book_cricket"
            )
            assert await alice.closed() == 1008
            # Bob never hears of Alice in Book Cricket: she just goes.
            gone = await bob.presence(pair.duo_id)
            assert (gone["state"], gone["activity"]) == ("offline", None)


async def test_a_game_with_no_room_is_a_protocol_violation(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A kind left out of the map is closed like a game from another room, not a crash.
    monkeypatch.delitem(ACTIVITY_ROOM, ActivityKind.BOOK_CRICKET)
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await alice.send(type="duo:join", duoId=pair.duo_id)
        await alice.next("duo:joined")
        await alice.send(
            type="room:enter", duoId=pair.duo_id, room="games", activity="book_cricket"
        )
        assert await alice.closed() == 1008
