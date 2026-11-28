"""Swim Team, live (spec, Swim Team): both phones say they're ready, the server
starts the swim for both at once, and each steer change is passed to the other
phone stamped with the server's time. Nothing of a swim is stored but the result.
game:input has its own budget, so steering can't trip the general frame limit."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest

from app.modules.realtime import swim as swim_state
from app.modules.realtime.protocol import CLOSE_RATE_LIMITED, GAME_INPUT_PER_SECOND
from tests.activities.conftest import answered, runs_url, start
from tests.after_dark.conftest import both_on, switch
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import Pair, matched_pair
from tests.realtime.conftest import Socket, deliver, ready, subscribed

KIND = "swim_team"


async def _swim(auth: AuthHarness) -> tuple[Pair, str]:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
    return pair, str(run["id"])


async def _join(live: Socket, duo_id: str) -> None:
    await live.send(type="duo:join", duoId=duo_id)
    await live.next("duo:joined")
    await live.send(type="room:enter", duoId=duo_id, room="games", activity=KIND)


async def _both_ready(pair: Pair, run_id: str, alice: Socket, bob: Socket) -> dict[str, Any]:
    await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
    await bob.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
    began = await alice.next("game:start")
    assert (await bob.next("game:start")) == began
    return began


async def test_both_ready_starts_once_for_both(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        await alice.silent("game:start", for_seconds=0.3)  # one phone isn't enough
        await bob.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        began = await alice.next("game:start")
        assert began == await bob.next("game:start")
        await alice.silent("game:start", for_seconds=0.3)  # once
    starts_in = datetime.fromisoformat(began["startAt"]) - datetime.fromisoformat(
        began["serverTime"]
    )
    assert 2.5 <= starts_in.total_seconds() <= 3.5
    assert began["runId"] == run_id
    assert isinstance(began["seed"], int)


async def test_input_is_relayed_to_the_other_only_and_not_stored(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        await alice.send(type="game:input", duoId=pair.duo_id, runId=run_id, tick=94, steer=1)
        heard = await bob.next("game:input")
        assert {k: heard[k] for k in ("duoId", "runId", "tick", "steer")} == {
            "duoId": pair.duo_id,
            "runId": run_id,
            "tick": 94,
            "steer": 1,
        }
        assert "serverTime" in heard
        await alice.silent("game:input", for_seconds=0.3)  # never echoed back
    keys = [key async for key in auth.app.state.redis.client.scan_iter(f"swim:{run_id}:*")]
    assert all(b"input" not in key for key in keys)


async def test_input_before_start_is_refused(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await alice.send(type="game:input", duoId=pair.duo_id, runId=run_id, tick=1, steer=1)
        refused = await alice.next("error")
        assert (refused["code"], refused["command"]) == ("game_not_started", "game:input")
        await bob.silent("game:input", for_seconds=0.3)


async def test_input_has_its_own_budget(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        for tick in range(GAME_INPUT_PER_SECOND):
            await alice.send(
                type="game:input", duoId=pair.duo_id, runId=run_id, tick=tick, steer=tick % 2
            )
        for _ in range(GAME_INPUT_PER_SECOND):
            await bob.next("game:input")
        await alice.send(type="game:input", duoId=pair.duo_id, runId=run_id, tick=99, steer=0)
        assert await alice.closed() == CLOSE_RATE_LIMITED


async def test_leave_ends_it_for_the_other(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        await alice.send(type="game:leave", duoId=pair.duo_id, runId=run_id)
        ended = await bob.next("game:ended")
        assert (ended["runId"], ended["reason"]) == (run_id, "left")


async def test_game_commands_for_another_run_or_kind_are_refused(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, _run_id = await _swim(auth)
    async with client_of(auth, pair.a) as alice_http:
        other = await start(alice_http, pair.duo_id, "this_or_that")
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await _join(alice, pair.duo_id)
        for run_id in (str(other["id"]), str(uuid.uuid4())):
            await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
            refused = await alice.next("error")
            assert (refused["code"], refused["command"]) == ("run_not_found", "game:ready")


async def test_game_commands_while_after_dark_is_off_are_refused(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    await switch(auth, pair, b=False)
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await _join(alice, pair.duo_id)
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        refused = await alice.next("error")
        assert (refused["code"], refused["command"]) == ("after_dark_off", "game:ready")


async def test_a_phone_back_after_its_ready_lapsed_still_gets_the_swim(auth: AuthHarness) -> None:
    """A reconnect more than 30 s in: the ready keys have lapsed, but the swim stands."""
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        began = await _both_ready(pair, run_id, alice, bob)
        redis = auth.app.state.redis.client
        await redis.delete(*[key async for key in redis.scan_iter(f"swim:{run_id}:ready:*")])
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        again = await alice.next("game:start")
        assert (again["seed"], again["startAt"]) == (began["seed"], began["startAt"])
        await bob.silent("game:start", for_seconds=0.3)  # only the phone that came back


async def test_ready_lapses_after_30_seconds(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await _join(alice, pair.duo_id)
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        await alice.silent("game:start", for_seconds=0.3)
        ttl = await auth.app.state.redis.client.ttl(f"swim:{run_id}:ready:{pair.a.student.user_id}")
    assert 0 < ttl <= swim_state.READY_SECONDS


async def test_ready_comes_from_the_game_screen(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with ready(auth.app, pair.a.student.cookies) as alice:
        await alice.send(type="duo:join", duoId=pair.duo_id)
        await alice.next("duo:joined")  # in the Duo, but not in the games room
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        refused = await alice.next("error")
    assert (refused["code"], refused["command"]) == ("not_in_game", "game:ready")


def _result(*, dropped: bool) -> dict[str, Any]:
    return {"type": "swim_result", "distance": 0, "ticks": 0, "dropped": dropped}


async def test_a_phone_that_already_sent_its_result_is_not_started_again(
    auth: AuthHarness,
) -> None:
    """Coming back after sending a result: no old start to swim (and no 0 m to send)."""
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        async with client_of(auth, pair.a) as alice_http:
            await answered(alice_http, pair.duo_id, run_id, "result", _result(dropped=False))
        await alice.send(type="game:ready", duoId=pair.duo_id, runId=run_id)
        refused = await alice.next("error")
        assert (refused["code"], refused["command"]) == ("already_submitted", "game:ready")
        await alice.silent("game:start", for_seconds=0.3)


@pytest.mark.parametrize("finish", ["result", "end"])
async def test_steering_stops_once_the_run_is_over(auth: AuthHarness, finish: str) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        async with client_of(auth, pair.b) as bob_http:
            if finish == "result":
                done = await answered(
                    bob_http, pair.duo_id, run_id, "result", _result(dropped=True)
                )
            else:
                response = await bob_http.post(runs_url(pair.duo_id, run_id, "end"))
                assert response.status_code == 200, response.text
                done = response.json()
        assert done["status"] == "completed"
        await deliver(auth)
        await alice.send(type="game:input", duoId=pair.duo_id, runId=run_id, tick=5, steer=1)
        refused = await alice.next("error")
        assert (refused["code"], refused["command"]) == ("game_not_started", "game:input")
        await bob.silent("game:input", for_seconds=0.5)
    assert await auth.app.state.redis.client.exists(f"swim:{run_id}:started") == 0


async def test_steering_stops_once_the_duo_ends(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair, run_id = await _swim(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await _join(alice, pair.duo_id)
        await _join(bob, pair.duo_id)
        await _both_ready(pair, run_id, alice, bob)
        async with client_of(auth, pair.b) as bob_http:
            assert (await bob_http.post(f"/v1/matches/{pair.duo_id}/unmatch")).status_code == 204
        await deliver(auth)
        await alice.next("duo:ended")
        await alice.send(type="game:input", duoId=pair.duo_id, runId=run_id, tick=5, steer=1)
        await bob.silent("game:input", for_seconds=0.5)
