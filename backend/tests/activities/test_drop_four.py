"""Drop Four geometry, replay, turns, and API behavior."""

from __future__ import annotations

import uuid
from typing import Any

import httpx
from sqlalchemy import select

from app.db.enums import MomentKind
from app.db.models import ActivityRun, DuoMoment, OutboxEvent
from app.modules.activities.rules import drop_four
from tests.activities.conftest import answered, run_of, runs_url, send_answer, start
from tests.activities.conftest import move as move_answer
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


def test_drop_four_lines_in_every_direction() -> None:
    cases = [
        (
            [("A", 0), ("B", 0), ("A", 1), ("B", 1), ("A", 2), ("B", 2), ("A", 3)],
            3,
            [(0, 0), (1, 0), (2, 0), (3, 0)],
        ),
        (
            [("A", 2), ("B", 0), ("A", 2), ("B", 0), ("A", 2), ("B", 1), ("A", 2)],
            2,
            [(2, 0), (2, 1), (2, 2), (2, 3)],
        ),
        (
            [
                ("A", 0),
                ("B", 1),
                ("A", 1),
                ("B", 2),
                ("A", 3),
                ("B", 2),
                ("A", 2),
                ("B", 3),
                ("A", 6),
                ("B", 3),
                ("A", 3),
            ],
            3,
            [(0, 0), (1, 1), (2, 2), (3, 3)],
        ),
        (
            [
                ("A", 6),
                ("B", 5),
                ("A", 5),
                ("B", 4),
                ("A", 3),
                ("B", 4),
                ("A", 4),
                ("B", 3),
                ("A", 0),
                ("B", 3),
                ("A", 3),
            ],
            3,
            [(3, 3), (4, 2), (5, 1), (6, 0)],
        ),
    ]

    for drops, last_column, expected in cases:
        columns: list[list[str]] = [[] for _ in range(drop_four.COLUMNS)]
        for index, (owner, column) in enumerate(drops):
            columns[column].append(owner)
            if index < len(drops) - 1:
                assert drop_four.winning_line(columns, column) is None
        assert drop_four.winning_line(columns, last_column) == expected


def test_drop_four_full_board_without_four_is_a_draw() -> None:
    played = [0, 2, 1, 3, 4, 6, 5] * 6
    columns: list[list[str]] = [[] for _ in range(drop_four.COLUMNS)]
    for index, column in enumerate(played):
        columns[column].append("A" if index % 2 == 0 else "B")

    assert drop_four.settle(columns, 5) == (None, True)

    a, b = uuid.uuid4(), uuid.uuid4()
    state = drop_four.replay((a, b), played)
    assert state.finished is True
    assert state.winner is None
    assert state.line is None
    assert state.mover is None


def test_drop_four_full_board_with_four_through_the_last_disc_is_a_win() -> None:
    columns: list[list[str]] = [[] for _ in range(drop_four.COLUMNS)]
    for index, column in enumerate([0, 2, 1, 3, 4, 6, 5] * 6):
        columns[column].append("A" if index % 2 == 0 else "B")
    columns[4][5] = "A"
    columns[5][5] = "A"

    assert drop_four.settle(columns, 4) == (
        [(2, 5), (3, 5), (4, 5), (5, 5), (6, 5)],
        True,
    )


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


async def _play_columns(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    columns: list[int],
    *,
    final_command_id: str | None = None,
) -> tuple[dict[str, Any], httpx.AsyncClient]:
    final_run: dict[str, Any] | None = None
    final_client: httpx.AsyncClient | None = None
    for number, column in enumerate(columns, start=1):
        client = alice if number % 2 == 1 else bob
        command_id = final_command_id if number == len(columns) else None
        response = await send_answer(
            client, duo_id, run_id, f"m{number}", move_answer(column), command_id
        )
        assert response.status_code == 201, response.text
        final_run = response.json()
        final_client = client
    assert final_run is not None
    assert final_client is not None
    return final_run, final_client


def _event_order(payload: dict[str, Any]) -> tuple[int, int]:
    change = payload["change"]
    if change == "started":
        return (0, 0)
    if change == "answered":
        return (1, int(str(payload["roundKey"])[1:]))
    return (2, 0)


async def test_drop_four_disc_falls_to_the_lowest_free_row(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(3))
        await answered(bob, pair.duo_id, run["id"], "m2", move_answer(3))
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    assert alice_run["columns"][3] == ["me", "them"]
    assert bob_run["columns"][3] == ["them", "me"]
    assert alice_run["columns"] == [[], [], [], ["me", "them"], [], [], []]


async def test_drop_four_refusals(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        for number, column in enumerate([0, 0, 0, 0, 0, 0], start=1):
            client = alice if number % 2 == 1 else bob
            await answered(client, pair.duo_id, run["id"], f"m{number}", move_answer(column))

        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m7", move_answer(0)),
            422,
            "answer_invalid",
            {"at": "full"},
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m7", move_answer(7)),
            422,
            "answer_invalid",
            {"at": "out_of_range"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "m7", move_answer(1)),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m8", move_answer(1)),
            422,
            "answer_invalid",
            {"roundKey": "unknown"},
        )

        accepted = await send_answer(
            alice, pair.duo_id, run["id"], "m7", move_answer(1), "reuse-id-0001"
        )
        assert accepted.status_code == 201, accepted.text
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "m7", move_answer(2), "reuse-id-0001"),
            422,
            "client_command_id_reused",
        )


async def test_drop_four_four_across_wins(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        final_run, _ = await _play_columns(
            alice, bob, pair.duo_id, run["id"], [0, 0, 1, 1, 2, 2, 3]
        )
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        moments = (
            await auth.db.scalars(
                select(DuoMoment).where(
                    DuoMoment.run_id == run["id"], DuoMoment.kind == MomentKind.DROP_FOUR
                )
            )
        ).all()
        payloads = (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        game_summary = (await _games(alice, pair.duo_id))["drop_four"]

    expected_line = [
        {"column": 0, "row": 0},
        {"column": 1, "row": 0},
        {"column": 2, "row": 0},
        {"column": 3, "row": 0},
    ]
    assert final_run["status"] == "completed"
    assert alice_run["winner"] == "me"
    assert alice_run["line"] == expected_line
    assert alice_run["turn"] is None
    assert bob_run["winner"] == "them"
    assert bob_run["line"] == expected_line
    assert stored_outcome == {
        "winner": str(pair.a.student.user_id),
        "line": [[0, 0], [1, 0], [2, 0], [3, 0]],
    }
    assert len(moments) == 1
    assert moments[0].kind is MomentKind.DROP_FOUR
    assert alice_run["moment"] is not None
    events = [payload for payload in payloads if payload["runId"] == run["id"]]
    assert [payload["change"] for payload in sorted(events, key=_event_order)] == [
        "started",
        *(["answered"] * 7),
        "completed",
    ]
    assert game_summary["played"] == 1
    assert game_summary["last"]["winner"] == "me"
    assert game_summary["last"]["score"] is None
    assert game_summary["last"]["summary"] is None
    assert game_summary["last"]["at"]


async def test_drop_four_full_board_is_a_draw(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    played = [0, 2, 1, 3, 4, 6, 5] * 6
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        final_run, _ = await _play_columns(alice, bob, pair.duo_id, run["id"], played)
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])
        stored_outcome = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == run["id"])
        )
        game_summary = (await _games(alice, pair.duo_id))["drop_four"]

    for view in (alice_run, bob_run):
        assert view["status"] == "completed"
        assert view["winner"] == "draw"
        assert view["line"] is None
        assert view["turn"] is None
    assert final_run["status"] == "completed"
    assert stored_outcome == {"winner": None, "line": None}
    assert game_summary["last"]["winner"] == "draw"


async def test_drop_four_retry_of_the_winning_disc_after_the_end_is_a_retry(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        first, final_client = await _play_columns(
            alice,
            bob,
            pair.duo_id,
            run["id"],
            [0, 0, 1, 1, 2, 2, 3],
            final_command_id="win-disc-0001",
        )
        retry = await send_answer(
            final_client,
            pair.duo_id,
            run["id"],
            "m7",
            move_answer(3),
            "win-disc-0001",
        )

    assert first["status"] == "completed"
    assert retry.status_code == 200, retry.text
    assert retry.json()["version"] == first["version"]


async def test_drop_four_an_ended_run_has_no_turn(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "drop_four")
        await answered(alice, pair.duo_id, run["id"], "m1", move_answer(3))
        ended = await alice.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        alice_run = await run_of(alice, pair.duo_id, run["id"])
        bob_run = await run_of(bob, pair.duo_id, run["id"])

    for view in (alice_run, bob_run):
        assert view["status"] == "completed"
        assert view["ended"] is True
        assert view["turn"] is None
        assert view["winner"] is None
        assert view["line"] is None
    assert alice_run["columns"][3] == ["me"]
