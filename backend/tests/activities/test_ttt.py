"""Tic-tac-toe replay, turns, and API behavior."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select

from app.db.enums import MomentKind
from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, Match, OutboxEvent
from app.modules.activities import service
from app.modules.activities.rules import ttt
from tests.activities.conftest import (
    answered,
    run_of,
    runs_url,
    send_answer,
    start,
)
from tests.activities.conftest import move as move_answer
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed


def test_ttt_replay_finds_the_first_line() -> None:
    a, b = uuid.uuid4(), uuid.uuid4()

    won = ttt.replay((a, b), [0, 3, 1, 4, 2])
    assert won.line == (0, 1, 2)
    assert won.winner == a
    assert won.finished
    assert won.mover is None

    draw = ttt.replay((a, b), [0, 1, 2, 4, 3, 5, 7, 6, 8])
    assert draw.line is None
    assert draw.winner is None
    assert draw.finished

    open_game = ttt.replay((a, b), [4])
    assert open_game.mover == b
    assert not open_game.finished


def test_ttt_a_move_making_two_lines_reports_the_first() -> None:
    a, b = uuid.uuid4(), uuid.uuid4()

    state = ttt.replay((a, b), [0, 1, 3, 2, 5, 6, 8, 7, 4])

    assert ttt.LINES == (
        (0, 1, 2),
        (3, 4, 5),
        (6, 7, 8),
        (0, 3, 6),
        (1, 4, 7),
        (2, 5, 8),
        (0, 4, 8),
        (2, 4, 6),
    )
    assert state.line == (3, 4, 5)
    assert state.winner == a


def test_ttt_new_content_swaps_x() -> None:
    a, b = uuid.uuid4(), uuid.uuid4()
    match = Match(user_low_id=a, user_high_id=b)

    assert ttt.new_content(match, b, []) == {"order": [str(b), str(a)]}
    earlier = [{"order": [str(a), str(b)]}]
    assert ttt.new_content(match, a, earlier) == {"order": [str(b), str(a)]}
    assert ttt.new_content(match, b, earlier) == {"order": [str(b), str(a)]}
    two_earlier = [*earlier, {"order": [str(b), str(a)]}]
    assert ttt.new_content(match, a, two_earlier) == {"order": [str(a), str(b)]}


def _problem(
    response: httpx.Response, status: int, code: str, fields: dict[str, str] | None = None
) -> None:
    assert response.status_code == status, response.text
    body = response.json()
    assert body["code"] == code
    if fields is not None:
        assert body["fields"] == fields


async def _games(client: httpx.AsyncClient, duo_id: str) -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}")
    assert response.status_code == 200, response.text
    games: dict[str, Any] = response.json()["games"]
    return games


async def _play_cells(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    cells: list[int],
) -> None:
    current = await run_of(alice, duo_id, run_id)
    number = len(current["moves"]) + 1
    client = alice if current["turn"] == "me" else bob
    for at in cells:
        await answered(client, duo_id, run_id, f"m{number}", move_answer(at))
        number += 1
        client = bob if client is alice else alice


async def _won_by_x(
    alice: httpx.AsyncClient, bob: httpx.AsyncClient, duo_id: str, run_id: str
) -> None:
    await _play_cells(alice, bob, duo_id, run_id, [0, 3, 1, 4, 2])


def _event_order(payload: dict[str, Any]) -> tuple[int, int]:
    change = payload["change"]
    if change == "started":
        return (0, 0)
    if change == "answered":
        return (1, int(str(payload["roundKey"])[1:]))
    return (2, 0)


async def test_ttt_starter_is_x_and_turns_alternate(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    fixed = datetime(2026, 11, 21, 18, 0, tzinfo=UTC)
    monkeypatch.setattr(service, "_now", lambda: fixed)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])

        assert alice_run["mark"] == "x"
        assert alice_run["turn"] == "me"
        assert alice_run["status"] == "inProgress"
        assert alice_run["board"] == [None] * 9
        assert alice_run["moves"] == []
        assert bob_run["mark"] == "o"
        assert bob_run["turn"] == "them"
        assert bob_run["status"] == "waitingForPartner"

        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(4))
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    assert bob_run["board"][4] == "them"
    assert bob_run["turn"] == "me"
    assert bob_run["status"] == "inProgress"
    assert bob_run["moves"] == [{"by": "them", "at": 4, "madeAt": "2026-11-21T18:00:00Z"}]


async def test_ttt_refusals(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m1", move_answer(0)),
            409,
            "not_your_part",
        )
        assert (
            await send_answer(alice, pair.duo_id, run["id"], "m1", move_answer(4))
        ).status_code == 201
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m2", move_answer(0)),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(4)),
            422,
            "answer_invalid",
            {"at": "taken"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(9)),
            422,
            "answer_invalid",
            {"at": "out_of_range"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(40)),
            422,
            "validation_failed",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m3", move_answer(0)),
            422,
            "answer_invalid",
            {"roundKey": "unknown"},
        )
        _problem(
            await send_answer(
                bob,
                pair.duo_id,
                run["id"],
                "m2",
                {"type": "choice", "choice": 0},
            ),
            422,
            "answer_invalid",
            {"answer": "wrong_type"},
        )
        _problem(
            await send_answer(
                alice, pair.duo_id, run["id"], "m1", move_answer(0), "new-command-ttt-1"
            ),
            409,
            "already_answered",
        )
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    assert bob_run["board"][0] is None
    assert len(bob_run["moves"]) == 1


async def test_ttt_retry_same_command_returns_run(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        first = await send_answer(
            alice, pair.duo_id, run["id"], "m1", move_answer(4), "cmd-ttt-0001"
        )
        retry = await send_answer(
            alice, pair.duo_id, run["id"], "m1", move_answer(4), "cmd-ttt-0001"
        )

    assert first.status_code == 201, first.text
    assert retry.status_code == 200, retry.text
    assert first.json()["version"] == retry.json()["version"]
    count = await auth.db.scalar(
        select(func.count()).select_from(ActivityAnswer).where(ActivityAnswer.run_id == run["id"])
    )
    assert count == 1


async def test_ttt_reused_command_id_for_another_cell_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        first = await send_answer(
            alice, pair.duo_id, run["id"], "m1", move_answer(4), "reuse-id-0001"
        )
        changed_cell = await send_answer(
            alice, pair.duo_id, run["id"], "m1", move_answer(0), "reuse-id-0001"
        )
        changed_key = await send_answer(
            alice, pair.duo_id, run["id"], "m3", move_answer(0), "reuse-id-0001"
        )
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    assert first.status_code == 201, first.text
    _problem(changed_cell, 422, "client_command_id_reused")
    _problem(changed_key, 422, "client_command_id_reused")
    assert bob_run["board"][0] is None


async def test_ttt_two_devices_sending_one_move_land_once(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with (
        client_of(auth, pair.a) as first_device,
        client_of(auth, pair.a) as second_device,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(first_device, pair.duo_id, "tic_tac_toe")
        first, second = await asyncio.gather(
            send_answer(
                first_device, pair.duo_id, run["id"], "m1", move_answer(4), "device-ttt-0001"
            ),
            send_answer(
                second_device, pair.duo_id, run["id"], "m1", move_answer(0), "device-ttt-0002"
            ),
        )
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    responses = (first, second)
    assert sorted(response.status_code for response in responses) == [201, 409]
    refused = next(response for response in responses if response.status_code == 409)
    _problem(refused, 409, "already_answered")
    count = await auth.db.scalar(
        select(func.count()).select_from(ActivityAnswer).where(ActivityAnswer.run_id == run["id"])
    )
    assert count == 1
    assert sum(cell is not None for cell in bob_run["board"]) == 1


async def test_ttt_three_in_a_line_wins(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await _won_by_x(alice, bob, pair.duo_id, run["id"])
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        moments = (
            await auth.db.scalars(
                select(DuoMoment).where(
                    DuoMoment.run_id == run["id"], DuoMoment.kind == MomentKind.TIC_TAC_TOE
                )
            )
        ).all()
        payloads = (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        game_summary = (await _games(alice, pair.duo_id))["tic_tac_toe"]

    assert alice_run["status"] == "completed"
    assert alice_run["winner"] == "me"
    assert alice_run["line"] == [0, 1, 2]
    assert alice_run["turn"] is None
    assert bob_run["winner"] == "them"
    assert bob_run["line"] == [0, 1, 2]
    assert stored_outcome == {"winner": str(pair.a.student.user_id), "line": [0, 1, 2]}
    assert len(moments) == 1
    assert moments[0].kind is MomentKind.TIC_TAC_TOE
    assert alice_run["moment"] is not None
    events = [payload for payload in payloads if payload["runId"] == run["id"]]
    assert [payload["change"] for payload in sorted(events, key=_event_order)] == [
        "started",
        "answered",
        "answered",
        "answered",
        "answered",
        "answered",
        "completed",
    ]
    assert sorted(payload["roundKey"] for payload in events if payload["change"] == "answered") == [
        "m1",
        "m2",
        "m3",
        "m4",
        "m5",
    ]
    assert game_summary["played"] == 1
    assert game_summary["last"]["winner"] == "me"
    assert game_summary["last"]["summary"] is None
    assert game_summary["last"]["score"] is None
    assert game_summary["last"]["at"]


async def test_ttt_full_board_without_a_line_is_a_draw(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    cells = [0, 1, 2, 4, 3, 5, 7, 6, 8]
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await _play_cells(alice, bob, pair.duo_id, run["id"], cells)
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        game_summary = (await _games(alice, pair.duo_id))["tic_tac_toe"]

    assert alice_run["winner"] == "draw"
    assert bob_run["winner"] == "draw"
    assert alice_run["line"] is None
    assert stored_outcome == {"winner": None, "line": None}
    assert game_summary["last"]["winner"] == "draw"


async def test_ttt_win_on_the_ninth_move_is_a_win_not_a_draw(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    cells = [0, 1, 2, 4, 5, 3, 7, 6, 8]
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await _play_cells(alice, bob, pair.duo_id, run["id"], cells)
        alice_run = await run_of(alice, pair.duo_id, run["id"])

    assert alice_run["winner"] == "me"
    assert alice_run["line"] == [2, 5, 8]


async def test_ttt_move_after_the_end_or_an_end_game_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "tic_tac_toe")
        await _won_by_x(alice, bob, pair.duo_id, first["id"])
        _problem(
            await send_answer(bob, pair.duo_id, first["id"], "m6", move_answer(5)),
            409,
            "run_closed",
        )

        second = await start(alice, pair.duo_id, "tic_tac_toe")
        ended = await alice.post(runs_url(pair.duo_id, second["id"], "end"))
        assert ended.status_code == 200, ended.text
        _problem(
            await send_answer(bob, pair.duo_id, second["id"], "m1", move_answer(0)),
            409,
            "run_closed",
        )


async def test_ttt_retry_of_the_winning_move_after_the_end_is_a_retry(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await _play_cells(alice, bob, pair.duo_id, run["id"], [0, 3, 1, 4])
        first = await send_answer(
            alice, pair.duo_id, run["id"], "m5", move_answer(2), "win-cmd-0001"
        )
        retry = await send_answer(
            alice, pair.duo_id, run["id"], "m5", move_answer(2), "win-cmd-0001"
        )

    assert first.status_code == 201, first.text
    assert first.json()["status"] == "completed"
    assert retry.status_code == 200, retry.text
    assert retry.json()["version"] == first.json()["version"]


async def test_ttt_an_ended_run_has_no_turn(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(4))
        ended = await alice.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        games = await _games(alice, pair.duo_id)
        moment_count = await auth.db.scalar(
            select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run["id"])
        )

    for view in (alice_run, bob_run):
        assert view["status"] == "completed"
        assert view["ended"] is True
        assert view["turn"] is None
        assert view["winner"] is None
        assert view["line"] is None
        assert view["board"][4] is not None
    assert moment_count == 0
    assert "tic_tac_toe" not in games


async def test_ttt_rematch_swaps_x_whoever_starts_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "tic_tac_toe")
        await _won_by_x(alice, bob, pair.duo_id, first["id"])

        second = await start(alice, pair.duo_id, "tic_tac_toe")
        alice_second = await run_of(alice, pair.duo_id, second["id"])
        bob_second = await run_of(bob, pair.duo_id, second["id"])
        assert alice_second["mark"] == "o"
        assert alice_second["turn"] == "them"
        assert bob_second["mark"] == "x"
        assert bob_second["turn"] == "me"

        await _play_cells(alice, bob, pair.duo_id, second["id"], [0, 3, 1, 4, 2])
        bob_second = await run_of(bob, pair.duo_id, second["id"])
        assert bob_second["winner"] == "me"

        third = await start(bob, pair.duo_id, "tic_tac_toe")
        bob_third = await run_of(bob, pair.duo_id, third["id"])
        alice_third = await run_of(alice, pair.duo_id, third["id"])

    assert bob_third["mark"] == "o"
    assert bob_third["turn"] == "them"
    assert alice_third["mark"] == "x"


async def test_ttt_an_ended_game_still_swaps_x(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "tic_tac_toe")
        await answered(alice, pair.duo_id, first["id"], "m1", move_answer(4))
        ended = await bob.post(runs_url(pair.duo_id, first["id"], "end"))
        assert ended.status_code == 200, ended.text

        second = await start(alice, pair.duo_id, "tic_tac_toe")
        alice_second = await run_of(alice, pair.duo_id, second["id"])
        bob_second = await run_of(bob, pair.duo_id, second["id"])

    assert alice_second["mark"] == "o"
    assert bob_second["mark"] == "x"
    assert bob_second["turn"] == "me"


async def test_ttt_moves_are_heard_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        await deliver(auth)
        await alice_live.next("activity:started")
        await bob_live.next("activity:started")

        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(4))
        await deliver(auth)
        heard = await bob_live.next("activity:answered")
        assert set(heard) == {"type", "duoId", "runId", "kind", "roundKey", "by", "at"}
        assert heard["kind"] == "tic_tac_toe"
        assert heard["roundKey"] == "m1"
        assert heard["by"] == "them"
        await alice_live.next("activity:answered")

        await _play_cells(alice, bob, pair.duo_id, run["id"], [1, 0, 2, 8])
        await deliver(auth)
        completed = await bob_live.next("activity:completed")

    assert completed["run"]["winner"] == "them"
    assert completed["run"]["turn"] is None
