"""Dots & Boxes geometry, replay, turns, and API behavior."""

from __future__ import annotations

import uuid
from typing import Any

import httpx
from sqlalchemy import select

from app.db.enums import MomentKind
from app.db.models import ActivityRun, DuoMoment, OutboxEvent
from app.modules.activities.rules import dots
from tests.activities.conftest import answered, run_of, runs_url, send_answer, start
from tests.activities.conftest import move as move_answer
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


def test_dots_ids() -> None:
    assert dots.box_lines(0) == (0, 4, 20, 21)
    assert dots.box_lines(15) == (15, 19, 38, 39)
    assert dots.boxes_of(0) == (0,)
    assert dots.boxes_of(4) == (0, 4)
    assert dots.boxes_of(21) == (0, 1)
    assert dots.boxes_of(24) == (3,)
    assert dots.boxes_of(39) == (15,)


def test_dots_line_counts_hold_for_any_board() -> None:
    horizontal = (dots.BOX_ROWS + 1) * dots.BOX_COLUMNS
    vertical = dots.BOX_ROWS * (dots.BOX_COLUMNS + 1)
    assert horizontal == dots.HORIZONTAL_LINES
    assert dots.LINES == horizontal + vertical == 40


def test_dots_every_line_in_order_ends_level() -> None:
    a, b = uuid.uuid4(), uuid.uuid4()

    state = dots.replay((a, b), range(40))

    assert state.boxes[0:4] == [b, b, b, b]
    assert state.boxes[4:8] == [a, a, a, a]
    assert state.boxes[8:12] == [b, b, b, b]
    assert state.boxes[12:16] == [a, a, a, a]
    assert state.finished is True
    assert state.mover is None
    assert state.closed[-1] == [15]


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


async def _play_lines(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    lines: list[int],
) -> None:
    for number, at in enumerate(lines, start=1):
        current = await run_of(alice, duo_id, run_id)
        client = alice if current["turn"] == "me" else bob
        await answered(client, duo_id, run_id, f"m{number}", move_answer(at))


async def _play_full_board(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    *,
    last_command_id: str | None = None,
) -> tuple[dict[str, Any], httpx.Response, httpx.AsyncClient, dict[str, Any], dict[str, Any]]:
    run = await start(alice, duo_id, "dots_and_boxes")
    senders = "ABABABABABABABABABABABBBBBAAAAABBBBBAAAA"
    assert len(senders) == 40
    current = run
    final_response: httpx.Response | None = None
    final_client: httpx.AsyncClient | None = None

    for index, at in enumerate(range(40)):
        client = alice if current["turn"] == "me" else bob
        assert ("A" if client is alice else "B") == senders[index]
        command_id = last_command_id if index == 39 else None
        response = await send_answer(
            client, duo_id, run["id"], f"m{index + 1}", move_answer(at), command_id
        )
        assert response.status_code == 201, response.text
        if index == 39:
            final_response = response
            final_client = client
        else:
            current = await run_of(alice, duo_id, run["id"])

    assert final_response is not None
    assert final_client is not None
    alice_run = await run_of(alice, duo_id, run["id"])
    bob_run = await run_of(bob, duo_id, run["id"])
    return run, final_response, final_client, alice_run, bob_run


def _event_order(payload: dict[str, Any]) -> tuple[int, int]:
    change = payload["change"]
    if change == "started":
        return (0, 0)
    if change == "answered":
        return (1, int(str(payload["roundKey"])[1:]))
    return (2, 0)


async def test_dots_closing_a_box_goes_again(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "dots_and_boxes")
        await _play_lines(alice, bob, pair.duo_id, run["id"], [0, 20, 4, 21])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        refused = await send_answer(alice, pair.duo_id, run["id"], "m5", move_answer(1))

    assert bob_run["boxes"][0] == "me"
    assert bob_run["turn"] == "me"
    assert bob_run["score"] == {"mine": 1, "theirs": 0}
    assert bob_run["moves"][-1]["closed"] == [0]
    assert bob_run["moves"][0]["closed"] == []
    _problem(refused, 409, "not_your_part")


async def test_dots_one_line_closing_two_boxes_counts_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "dots_and_boxes")
        await _play_lines(alice, bob, pair.duo_id, run["id"], [0, 4, 20, 1, 5, 22, 21])
        alice_run = await run_of(alice, pair.duo_id, run["id"])

    assert alice_run["boxes"][0] == alice_run["boxes"][1] == "me"
    assert alice_run["score"] == {"mine": 2, "theirs": 0}
    assert alice_run["moves"][-1]["closed"] == [0, 1]
    assert alice_run["turn"] == "me"


async def test_dots_refusals(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "dots_and_boxes")
        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(0))

        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(0)),
            422,
            "answer_invalid",
            {"at": "taken"},
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m2", move_answer(1)),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m3", move_answer(1)),
            422,
            "answer_invalid",
            {"roundKey": "unknown"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(40)),
            422,
            "validation_failed",
        )

        accepted = await send_answer(
            bob, pair.duo_id, run["id"], "m2", move_answer(1), "reuse-id-0001"
        )
        assert accepted.status_code == 201, accepted.text
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m2", move_answer(2), "reuse-id-0001"),
            422,
            "client_command_id_reused",
        )


async def test_dots_full_game_completes_level(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run, final_response, _, alice_run, bob_run = await _play_full_board(alice, bob, pair.duo_id)
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        moments = (
            await auth.db.scalars(
                select(DuoMoment).where(
                    DuoMoment.run_id == run["id"], DuoMoment.kind == MomentKind.DOTS_AND_BOXES
                )
            )
        ).all()
        payloads = (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        game_summary = (await _games(alice, pair.duo_id))["dots_and_boxes"]

    assert final_response.json()["status"] == "completed"
    for view in (alice_run, bob_run):
        assert view["winner"] == "draw"
        assert view["score"] == {"mine": 8, "theirs": 8}
        assert view["turn"] is None
    assert stored_outcome == {
        "winner": None,
        "score": {str(pair.a.student.user_id): 8, str(pair.b.student.user_id): 8},
    }
    assert len(moments) == 1
    assert moments[0].kind is MomentKind.DOTS_AND_BOXES
    events = [payload for payload in payloads if payload["runId"] == run["id"]]
    assert [payload["change"] for payload in sorted(events, key=_event_order)] == [
        "started",
        *(["answered"] * 40),
        "completed",
    ]
    assert game_summary["played"] == 1
    assert game_summary["last"]["winner"] == "draw"
    assert game_summary["last"]["summary"] == "8 to 8"
    assert game_summary["last"]["score"] == {"mine": 8, "theirs": 8}
    assert game_summary["last"]["at"]


# A full board that the starter takes 9 to 7 (found by replaying shuffles).
DECISIVE = [
    7, 6, 34, 13, 32, 9, 3, 28, 8, 1, 10, 17, 37, 20, 35, 16, 19, 36, 15, 22,
    14, 18, 39, 0, 4, 26, 33, 31, 2, 23, 38, 29, 25, 5, 21, 27, 11, 30, 12, 24,
]  # fmt: skip


async def test_dots_decisive_game_stores_and_shows_the_winner(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "dots_and_boxes")
        await _play_lines(alice, bob, pair.duo_id, run["id"], DECISIVE)
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        alice_games = (await _games(alice, pair.duo_id))["dots_and_boxes"]
        bob_games = (await _games(bob, pair.duo_id))["dots_and_boxes"]

    assert alice_run["status"] == "completed"
    assert alice_run["winner"] == "me"
    assert alice_run["score"] == {"mine": 9, "theirs": 7}
    assert bob_run["winner"] == "them"
    assert bob_run["score"] == {"mine": 7, "theirs": 9}
    assert stored_outcome == {
        "winner": str(pair.a.student.user_id),
        "score": {str(pair.a.student.user_id): 9, str(pair.b.student.user_id): 7},
    }
    assert alice_games["last"]["winner"] == "me"
    assert alice_games["last"]["summary"] == "9 to 7"
    assert bob_games["last"]["winner"] == "them"
    assert bob_games["last"]["summary"] == "7 to 9"


async def test_dots_retry_of_the_last_line_after_the_end_is_a_retry(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run, first, final_client, _, _ = await _play_full_board(
            alice, bob, pair.duo_id, last_command_id="last-line-0001"
        )
        retry = await send_answer(
            final_client,
            pair.duo_id,
            run["id"],
            "m40",
            move_answer(39),
            "last-line-0001",
        )

    assert first.status_code == 201, first.text
    assert retry.status_code == 200, retry.text
    assert retry.json()["version"] == first.json()["version"]


async def test_dots_an_ended_run_has_no_turn(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "dots_and_boxes")
        await _play_lines(alice, bob, pair.duo_id, run["id"], [0, 20, 4, 21])
        ended = await alice.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    for view in (alice_run, bob_run):
        assert view["status"] == "completed"
        assert view["ended"] is True
        assert view["turn"] is None
        assert view["winner"] is None
    assert bob_run["score"] == {"mine": 1, "theirs": 0}
    assert bob_run["boxes"][0] == "me"
