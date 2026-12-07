"""Integration, WebSocket, concurrency, security & persistence tests for Campus Games."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import Identity, MatchStatus
from app.db.models import CollegeMembership, Match, Profile
from app.modules.campus_games.engines import quiz as quiz_engine
from tests.auth.conftest import AuthHarness, open_harness
from tests.campus.conftest import Student, act_as
from tests.profiles.conftest import verified_student
from tests.realtime.conftest import ready, subscribed


@pytest.fixture
async def games_auth(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    """Full app harness (PostgreSQL + Valkey + FastAPI) without needing S3/RustFS."""
    async for harness in open_harness(db_engine):
        yield harness


async def make_student(harness: AuthHarness, name: str = "Test Student") -> Student:
    signed_in = await verified_student(harness)
    user_id = uuid.UUID(signed_in["user"]["id"])
    college_id = await harness.db.scalar(
        select(CollegeMembership.college_id).where(CollegeMembership.user_id == user_id)
    )
    assert college_id is not None
    public_id = uuid.uuid4()
    username = f"u{uuid.uuid4().hex[:8]}"
    harness.db.add(
        Profile(
            user_id=user_id,
            public_id=public_id,
            college_id=college_id,
            username=username,
            name=name,
            birth_date=date(2004, 5, 12),
            identity=Identity.WOMAN,
            program="Computer Science",
            year="2nd year",
            semester="Semester 4",
            graduation_year="2028",
            city="Gwalior",
            bio="Campus gamer.",
            completeness=100,
            onboarding_completed_at=datetime.now(UTC),
        )
    )
    await harness.db.commit()
    cookies = httpx.Cookies()
    for cookie_name, cookie_val in harness.client.cookies.items():
        cookies.set(cookie_name, cookie_val)
    return Student(
        user_id=user_id,
        public_id=str(public_id),
        username=username,
        cookies=cookies,
    )


async def _create_room(
    auth: AuthHarness,
    game_type: str = "ludo",
    visibility: str = "private",
    max_players: int = 2,
    expect: int = 201,
) -> dict[str, Any]:
    resp = await auth.client.post(
        "/v1/games/rooms",
        json={"gameType": game_type, "visibility": visibility, "maxPlayers": max_players},
    )
    assert resp.status_code == expect, resp.text
    out: dict[str, Any] = resp.json()
    return out


async def test_unauthenticated_rejected(games_auth: AuthHarness) -> None:
    resp = await games_auth.client.get("/v1/games/lobby")
    assert resp.status_code == 401


async def test_room_creation_join_reconnection_and_stranger_auth(games_auth: AuthHarness) -> None:
    alice = await make_student(games_auth, name="Alice Rao")
    bob = await make_student(games_auth, name="Bob Mehta")
    eve = await make_student(games_auth, name="Eve Nair")

    act_as(games_auth, alice)
    room = await _create_room(games_auth, game_type="ludo", visibility="private", max_players=2)
    assert room["gameType"] == "ludo"
    assert len(room["roomCode"]) == 6
    assert room["status"] == "waiting"

    # Bob joins via room code
    act_as(games_auth, bob)
    joined = await games_auth.client.post(
        "/v1/games/rooms/join", json={"roomCode": room["roomCode"]}
    )
    assert joined.status_code == 200, joined.text
    assert len(joined.json()["players"]) == 2

    # Non-host cannot start
    non_host = await games_auth.client.post(f"/v1/games/rooms/{room['id']}/start")
    assert non_host.status_code == 403

    # Host starts match
    act_as(games_auth, alice)
    started = await games_auth.client.post(f"/v1/games/rooms/{room['id']}/start")
    assert started.status_code == 200, started.text
    assert started.json()["status"] == "playing"

    # Stranger cannot inspect active room
    act_as(games_auth, eve)
    stranger = await games_auth.client.get(f"/v1/games/rooms/{room['id']}")
    assert stranger.status_code == 404

    # Reconnection: Bob sees activeRoom in lobby and can fetch full state
    act_as(games_auth, bob)
    lobby = (await games_auth.client.get("/v1/games/lobby")).json()
    assert lobby["activeRoom"]["roomId"] == room["id"]
    resynced = await games_auth.client.get(f"/v1/games/rooms/{room['id']}")
    assert resynced.status_code == 200
    assert resynced.json()["id"] == room["id"]


async def test_two_player_realtime_ws_sync_and_invites(games_auth: AuthHarness) -> None:
    await subscribed(games_auth.app)
    alice = await make_student(games_auth, name="Alice Verma")
    bob = await make_student(games_auth, name="Bob Singh")

    async with (
        ready(games_auth.app, alice.cookies) as alice_ws,
        ready(games_auth.app, bob.cookies) as bob_ws,
    ):
        act_as(games_auth, alice)
        room = await _create_room(games_auth, game_type="chess", visibility="friends")
        inv_resp = await games_auth.client.post(
            "/v1/games/invites",
            json={"roomId": room["id"], "toPublicId": bob.public_id},
        )
        assert inv_resp.status_code == 201, inv_resp.text
        invite = inv_resp.json()

        # Bob receives real-time invite over /v1/realtime
        ws_inv = await bob_ws.next("campus_game:invite")
        assert ws_inv["invite"]["id"] == invite["id"]

        # Bob accepts invite
        act_as(games_auth, bob)
        acc = await games_auth.client.post(f"/v1/games/invites/{invite['id']}/accept")
        assert acc.status_code == 200, acc.text
        assert (await alice_ws.next("campus_game:invite:accepted"))["roomId"] == room["id"]

        # Alice starts chess
        act_as(games_auth, alice)
        start = await games_auth.client.post(f"/v1/games/rooms/{room['id']}/start")
        assert start.status_code == 200
        assert (await bob_ws.next("campus_game:state"))["roomId"] == room["id"]

        # Play via WebSocket command (campus_game:action) -> Bob gets live state event!
        await alice_ws.send(
            type="campus_game:action",
            roomId=room["id"],
            action="move",
            payload={"from": "e2", "to": "e4"},
        )
        ack = await alice_ws.next("campus_game:room")
        assert ack["room"]["state"]["turn"] == "b"
        bob_event = await bob_ws.next("campus_game:state")
        assert bob_event["roomId"] == room["id"]


async def test_concurrent_ludo_rolls_and_turn_enforcement(games_auth: AuthHarness) -> None:
    alice = await make_student(games_auth, name="Alice Concurrent")
    bob = await make_student(games_auth, name="Bob Concurrent")

    act_as(games_auth, alice)
    room = await _create_room(games_auth, game_type="ludo")
    act_as(games_auth, bob)
    await games_auth.client.post("/v1/games/rooms/join", json={"roomCode": room["roomCode"]})
    act_as(games_auth, alice)
    await games_auth.client.post(f"/v1/games/rooms/{room['id']}/start")

    # Bob tries rolling out of turn -> 422
    act_as(games_auth, bob)
    bad = await games_auth.client.post(
        f"/v1/games/rooms/{room['id']}/action",
        json={"action": "roll", "payload": {}},
    )
    assert bad.status_code == 422

    # Two concurrent rolls by Alice: row lock serializes them so one succeeds and
    # at most one state transition happens cleanly (no 500 or double roll).
    act_as(games_auth, alice)
    r1, r2 = await asyncio.gather(
        games_auth.client.post(
            f"/v1/games/rooms/{room['id']}/action", json={"action": "roll", "payload": {}}
        ),
        games_auth.client.post(
            f"/v1/games/rooms/{room['id']}/action", json={"action": "roll", "payload": {}}
        ),
    )
    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses in ([200, 422], [200, 200])
    assert any(s == 200 for s in statuses)


async def test_chess_match_completion_stats_achievements_and_leaderboard(
    games_auth: AuthHarness,
) -> None:
    alice = await make_student(games_auth, name="Alice Champion")
    bob = await make_student(games_auth, name="Bob Challenger")

    act_as(games_auth, alice)
    room = await _create_room(games_auth, game_type="chess")
    act_as(games_auth, bob)
    await games_auth.client.post("/v1/games/rooms/join", json={"roomCode": room["roomCode"]})
    act_as(games_auth, alice)
    await games_auth.client.post(f"/v1/games/rooms/{room['id']}/start")

    seq: list[tuple[Student, str, str]] = [
        (alice, "e2", "e4"),
        (bob, "e7", "e5"),
        (alice, "f1", "c4"),
        (bob, "b8", "c6"),
        (alice, "d1", "h5"),
        (bob, "g8", "f6"),
        (alice, "h5", "f7"),
    ]
    last_body: dict[str, Any] = {}
    for player, frm, to in seq:
        act_as(games_auth, player)
        resp = await games_auth.client.post(
            f"/v1/games/rooms/{room['id']}/action",
            json={"action": "move", "payload": {"from": frm, "to": to}},
        )
        assert resp.status_code == 200, resp.text
        last_body = resp.json()

    assert last_body["status"] == "finished"
    assert last_body["winnerPublicId"] == alice.public_id

    # Verify stats, achievements, recent matches & leaderboard
    act_as(games_auth, alice)
    lobby = (await games_auth.client.get("/v1/games/lobby")).json()
    assert lobby["stats"]["wins"] == 1
    assert lobby["stats"]["chessWins"] == 1
    assert lobby["stats"]["totalPoints"] > 0
    ach_ids = {a["id"] for a in lobby["stats"]["achievements"]}
    assert {"first_match", "first_win", "chess_master"} <= ach_ids
    assert len(lobby["recentMatches"]) == 1
    assert lobby["leaderboard"][0]["person"]["publicId"] == alice.public_id

    # Player profile endpoint respects same campus & returns Bob's stats
    prof = (await games_auth.client.get(f"/v1/games/players/{bob.public_id}")).json()
    assert prof["stats"]["losses"] == 1


async def test_blocked_user_cannot_join_invite_or_see_profile(games_auth: AuthHarness) -> None:
    alice = await make_student(games_auth, name="Alice Safe")
    bob = await make_student(games_auth, name="Bob Blocked")

    act_as(games_auth, alice)
    room = await _create_room(games_auth, game_type="quiz_battle", visibility="campus")
    block_resp = await games_auth.client.post("/v1/blocks", json={"profileId": bob.public_id})
    assert block_resp.status_code == 204

    act_as(games_auth, bob)
    # Open room hidden from blocked user
    lobby = (await games_auth.client.get("/v1/games/lobby")).json()
    assert all(r["id"] != room["id"] for r in lobby["openRooms"])
    # Cannot join by code
    join = await games_auth.client.post("/v1/games/rooms/join", json={"roomCode": room["roomCode"]})
    assert join.status_code == 404
    # Cannot view player profile
    prof = await games_auth.client.get(f"/v1/games/players/{alice.public_id}")
    assert prof.status_code == 404


async def test_quiz_battle_and_word_battle_two_account_flows(games_auth: AuthHarness) -> None:
    await subscribed(games_auth.app)
    alice = await make_student(games_auth, name="Alice Quiz")
    bob = await make_student(games_auth, name="Bob Word")

    # Make them accepted friends (Match) so friendsOnline & quickInvite work
    low, high = sorted([alice.user_id, bob.user_id])
    games_auth.db.add(Match(user_low_id=low, user_high_id=high, status=MatchStatus.ACTIVE))
    await games_auth.db.commit()

    async with ready(games_auth.app, bob.cookies) as bob_ws:
        # Alice checks lobby -> Bob is online! Quick invites Bob to Quiz Battle
        act_as(games_auth, alice)
        lobby = (await games_auth.client.get("/v1/games/lobby")).json()
        assert any(
            f["person"]["publicId"] == bob.public_id and f["presence"] == "online"
            for f in lobby["friendsOnline"]
        )

        qr_resp = await games_auth.client.post(
            "/v1/games/invites/quick",
            json={"gameType": "quiz_battle", "toPublicId": bob.public_id},
        )
        assert qr_resp.status_code == 201, qr_resp.text
        qroom = qr_resp.json()
        inv_ev = await bob_ws.next("campus_game:invite")

        # Bob accepts and Alice starts Quiz Battle
        act_as(games_auth, bob)
        assert (
            await games_auth.client.post(f"/v1/games/invites/{inv_ev['invite']['id']}/accept")
        ).status_code == 200
        act_as(games_auth, alice)
        started = (await games_auth.client.post(f"/v1/games/rooms/{qroom['id']}/start")).json()
        qid = started["state"]["currentQuestion"]["id"]
        assert "correct" not in started["state"]["currentQuestion"]
        correct_idx = next(q["correct"] for q in quiz_engine.QUESTION_BANK if q["id"] == qid)

        # Both answer round 0 -> reveals round with speed points
        r_a = await games_auth.client.post(
            f"/v1/games/rooms/{qroom['id']}/action",
            json={"action": "answer", "payload": {"choice": correct_idx}},
        )
        assert r_a.status_code == 200
        assert r_a.json()["state"]["phase"] == "question"

        act_as(games_auth, bob)
        r_b = await games_auth.client.post(
            f"/v1/games/rooms/{qroom['id']}/action",
            json={"action": "answer", "payload": {"choice": (correct_idx + 1) % 4}},
        )
        assert r_b.status_code == 200
        assert r_b.json()["state"]["phase"] == "reveal"
        assert r_b.json()["state"]["scores"][alice.public_id] >= 100

        # Advance to round 1, then Bob forfeits -> Alice wins Quiz Battle
        assert (
            await games_auth.client.post(
                f"/v1/games/rooms/{qroom['id']}/action",
                json={"action": "next_round", "payload": {}},
            )
        ).json()["state"]["round"] == 1
        assert (
            await games_auth.client.post(f"/v1/games/rooms/{qroom['id']}/leave")
        ).status_code == 204
        fin_q = (await games_auth.client.get(f"/v1/games/rooms/{qroom['id']}")).json()
        assert fin_q["status"] == "finished"
        assert fin_q["winnerPublicId"] == alice.public_id

    # Word Battle: create, join, start, submit valid & invalid words
    act_as(games_auth, alice)
    wroom = await _create_room(games_auth, game_type="word_battle", max_players=2)
    act_as(games_auth, bob)
    assert (
        await games_auth.client.post("/v1/games/rooms/join", json={"roomCode": wroom["roomCode"]})
    ).status_code == 200
    act_as(games_auth, alice)
    w_start = (await games_auth.client.post(f"/v1/games/rooms/{wroom['id']}/start")).json()
    rack = w_start["state"]["rack"]
    assert len(rack) == 7

    # Invalid word rejected (422)
    bad_w = await games_auth.client.post(
        f"/v1/games/rooms/{wroom['id']}/action",
        json={"action": "submit_word", "payload": {"word": "zzz"}},
    )
    assert bad_w.status_code == 422

    # Find a valid 3+ letter word from the current rack using server WORDS set
    from collections import Counter

    from app.modules.campus_games.engines.words_data import WORDS

    rc = Counter(ch.lower() for ch in rack)
    valid_word = next(
        w for w in WORDS if len(w) >= 4 and all(Counter(w)[c] <= rc[c] for c in Counter(w))
    )
    ok_w = await games_auth.client.post(
        f"/v1/games/rooms/{wroom['id']}/action",
        json={"action": "submit_word", "payload": {"word": valid_word}},
    )
    assert ok_w.status_code == 200, ok_w.text
    assert ok_w.json()["state"]["scores"][alice.public_id] >= 20
