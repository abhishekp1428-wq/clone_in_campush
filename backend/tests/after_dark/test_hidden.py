"""While either member has After dark off, it's hidden from both, everywhere, and
nothing is deleted (spec, Server design: "filtered out for both members").

The Duo is set up while both have it on: an After Dark pack under way (one
answer in), another played to the end (with its moment), a pending invitation
to a third, and a public game. Then one member switches off, and every surface
that could show or change an After dark game is checked.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import func, select

from app.db.models import ActivityRun, DuoInvitation, DuoMoment
from tests.activities.conftest import answered, run_of, runs_url, send_answer, start
from tests.after_dark.conftest import both_on, switch
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import Pair, as_member, get_duo, matched_pair
from tests.realtime.conftest import deliver, ready, subscribed
from tests.rooms.conftest import invite, rooms_of

LIKELY = "who_more_likely_after_dark"
NEVER = "never_have_i_ever_after_dark"
AFTER_DARK = {LIKELY, NEVER, "truth_or_dare", "egg_race", "swim_team"}
POINT = {"type": "point", "at": "me"}
HAVE = {"type": "have", "have": True}


@dataclass
class Shelf:
    pair: Pair
    open_run: dict[str, Any]
    done_run: dict[str, Any]
    public_run: dict[str, Any]
    invitation_id: str


async def _set_up(auth: AuthHarness) -> Shelf:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        done = await start(alice, pair.duo_id, LIKELY)
        for key in done["questionIds"]:
            await answered(alice, pair.duo_id, done["id"], key, POINT)
            await answered(bob, pair.duo_id, done["id"], key, POINT)
        open_run = await start(alice, pair.duo_id, NEVER)
        await answered(alice, pair.duo_id, open_run["id"], open_run["questionIds"][0], HAVE)
        public = await start(alice, pair.duo_id, "this_or_that")
        sent = await invite(alice, pair.duo_id, "games", "egg_race")
        assert sent.status_code == 201, sent.text
    await switch(auth, pair, b=False)
    return Shelf(pair, open_run, done, public, sent.json()["id"])


async def _count(auth: AuthHarness, model: Any, match_id: str) -> int:
    value = await auth.db.scalar(
        select(func.count()).select_from(model).where(model.match_id == uuid.UUID(match_id))
    )
    return int(value or 0)


def _refused(response: httpx.Response) -> None:
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "after_dark_off"


async def test_starting_an_after_dark_game_is_refused(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    runs_before = await _count(auth, ActivityRun, shelf.pair.duo_id)
    for member in (shelf.pair.a, shelf.pair.b):
        async with client_of(auth, member) as client:
            for kind in sorted(AFTER_DARK):
                _refused(await client.post(runs_url(shelf.pair.duo_id), json={"kind": kind}))
    assert await _count(auth, ActivityRun, shelf.pair.duo_id) == runs_before


async def test_answering_revealing_or_ending_one_is_refused(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    run_id = shelf.open_run["id"]
    async with client_of(auth, shelf.pair.b) as bob, client_of(auth, shelf.pair.a) as alice:
        key = shelf.open_run["questionIds"][1]
        _refused(await send_answer(alice, shelf.pair.duo_id, run_id, key, HAVE))
        _refused(await send_answer(bob, shelf.pair.duo_id, run_id, key, HAVE))
        for action, body in (("reveal", None), ("rounds", {"after": 1}), ("end", None)):
            _refused(await bob.post(runs_url(shelf.pair.duo_id, run_id, action), json=body))
    stored = await auth.db.get(ActivityRun, uuid.UUID(run_id))
    assert stored is not None
    assert stored.status.value == "open"  # switching off ends nothing


async def test_reading_one_by_id_is_refused(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    for member in (shelf.pair.a, shelf.pair.b):
        async with client_of(auth, member) as client:
            for run in (shelf.open_run, shelf.done_run):
                _refused(await client.get(runs_url(shelf.pair.duo_id, run["id"])))


async def test_the_run_list_leaves_them_out(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    async with client_of(auth, shelf.pair.a) as alice:
        for query in ("", f"?kind={NEVER}", f"?kind={LIKELY}", "?open=true", "?open=false"):
            listed = (await alice.get(runs_url(shelf.pair.duo_id) + query)).json()["items"]
            assert not {item["kind"] for item in listed} & AFTER_DARK, query
        everything = (await alice.get(runs_url(shelf.pair.duo_id))).json()["items"]
    assert [item["id"] for item in everything] == [shelf.public_run["id"]]


async def test_counts_and_played_leave_them_out(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    for member in (shelf.pair.a, shelf.pair.b):
        as_member(auth, member)
        snapshot = (await get_duo(auth, shelf.pair.duo_id)).json()
        assert snapshot["activity"]["runs"] == 1  # the public game only
        assert not set(snapshot["games"]) & AFTER_DARK
        listed = (await auth.client.get("/v1/matches")).json()["items"]
        (match,) = [item for item in listed if item["matchId"] == shelf.pair.duo_id]
        assert match["activity"]["runs"] == 1


async def test_moments_leave_them_out(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    assert await _count(auth, DuoMoment, shelf.pair.duo_id) == 1  # kept, not deleted
    for member in (shelf.pair.a, shelf.pair.b):
        as_member(auth, member)
        page = (await auth.client.get(f"/v1/duos/{shelf.pair.duo_id}/moments")).json()
        assert page["items"] == []


async def test_a_pending_invitation_is_hidden_and_a_new_one_refused(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    assert await _count(auth, DuoInvitation, shelf.pair.duo_id) == 1  # kept, not deleted
    async with client_of(auth, shelf.pair.a) as alice, client_of(auth, shelf.pair.b) as bob:
        for client in (alice, bob):
            rooms = await rooms_of(client, shelf.pair.duo_id)
            assert rooms["invitations"] == []
        _refused(await invite(alice, shelf.pair.duo_id, "games", "swim_team"))
        answer = await bob.post(
            f"/v1/duos/{shelf.pair.duo_id}/invitations/{shelf.invitation_id}/response",
            json={"accept": True},
        )
        _refused(answer)
        # An invitation to another game still works, from either of them: the hidden one
        # can't hold the room ("They've already invited you there" would name it).
        assert (await invite(bob, shelf.pair.duo_id, "games", "this_or_that")).status_code == 201


async def test_realtime_says_nothing(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
    ):
        run = await start(alice, pair.duo_id, NEVER)
        await answered(alice, pair.duo_id, run["id"], run["questionIds"][0], HAVE)
        await switch(auth, pair, b=False)  # before the events are delivered
        await deliver(auth)
        for live in (alice_live, bob_live):
            await live.next("duo:after-dark")
            await live.silent("activity:started", "activity:answered", for_seconds=0.5)


async def _in_games(live: Any, duo_id: str) -> dict[str, Any]:
    """The next presence update that has the other member in the games room."""
    while True:
        update: dict[str, Any] = await live.presence(duo_id)
        if update["room"] == "games":
            return update


async def test_presence_hides_the_game(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
    ):
        await bob_live.send(type="duo:join", duoId=pair.duo_id)
        await bob_live.next("duo:joined")
        await alice_live.send(type="duo:join", duoId=pair.duo_id)
        await alice_live.next("duo:joined")
        await alice_live.send(type="room:enter", duoId=pair.duo_id, room="games", activity=NEVER)
        assert (await _in_games(bob_live, pair.duo_id))["activity"] == NEVER
        await switch(auth, pair, a=False)
        await alice_live.send(type="room:leave", duoId=pair.duo_id, room="games")
        await alice_live.send(type="room:enter", duoId=pair.duo_id, room="games", activity=NEVER)
        seen = await _in_games(bob_live, pair.duo_id)
        assert seen["activity"] is None  # in the games, no game named


async def test_switching_back_on_brings_everything_back(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    await switch(auth, shelf.pair, b=True)
    async with client_of(auth, shelf.pair.b) as bob:
        listed = (await bob.get(runs_url(shelf.pair.duo_id))).json()["items"]
        assert {item["id"] for item in listed} == {
            shelf.open_run["id"],
            shelf.done_run["id"],
            shelf.public_run["id"],
        }
        resumed = await run_of(bob, shelf.pair.duo_id, shelf.open_run["id"])
        assert resumed["partnerAnswered"] == [shelf.open_run["questionIds"][0]]
        rooms = await rooms_of(bob, shelf.pair.duo_id)
        assert [item["id"] for item in rooms["invitations"]] == [shelf.invitation_id]
        moments = (await bob.get(f"/v1/duos/{shelf.pair.duo_id}/moments")).json()["items"]
        assert [item["runId"] for item in moments] == [shelf.done_run["id"]]
    as_member(auth, shelf.pair.a)
    snapshot = (await get_duo(auth, shelf.pair.duo_id)).json()
    assert snapshot["activity"]["runs"] == 3
    assert snapshot["games"][LIKELY]["played"] == 1


async def test_other_games_are_untouched(auth: AuthHarness) -> None:
    shelf = await _set_up(auth)
    async with client_of(auth, shelf.pair.a) as alice:
        run = await run_of(alice, shelf.pair.duo_id, shelf.public_run["id"])
        await answered(
            alice,
            shelf.pair.duo_id,
            run["id"],
            run["questionIds"][0],
            {
                "type": "choice",
                "choice": 0,
            },
        )
        assert (await alice.post(runs_url(shelf.pair.duo_id, run["id"], "end"))).status_code == 200


def test_no_notification_names_an_activity() -> None:
    """A push can show on a lock screen: none may name an After dark game. Nothing
    under notifications builds a message from an activity's kind today; anything
    that starts to must go through after_dark (this catches it at review)."""
    folder = Path(__file__).resolve().parents[2] / "app" / "modules" / "notifications"
    for path in folder.glob("*.py"):
        body = path.read_text(encoding="utf-8")
        if re.search(r"\bActivityKind\b|activity_kind|\.kind\.value", body):
            assert "after_dark" in body, path.name
