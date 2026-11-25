"""What a Duo shows of its games: how many times played, and the last result only."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update

from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun, DuoMoment, OutboxEvent
from app.modules.activities import service
from tests.activities.conftest import answered, run_of, runs_url, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


def throw(value: str) -> dict[str, Any]:
    return {"type": "throw", "throw": value}


async def _play(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    rounds: list[tuple[str, str]],
) -> dict[str, Any]:
    run = await start(alice, duo_id, "stone_paper_scissors")
    for n, (a, b) in enumerate(rounds, start=1):
        await answered(alice, duo_id, run["id"], f"r{n}", throw(a))
        await answered(bob, duo_id, run["id"], f"r{n}", throw(b))
    return run


async def _games(client: httpx.AsyncClient, duo_id: str) -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}")
    assert response.status_code == 200, response.text
    games: dict[str, Any] = response.json()["games"]
    return games


async def test_games_summary_counts_and_last_result_from_viewer_side(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    won = [("stone", "scissors")] * 3
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        assert await _games(alice, pair.duo_id) == {}
        await _play(alice, bob, pair.duo_id, won)
        mine = (await _games(alice, pair.duo_id))["stone_paper_scissors"]
        theirs = (await _games(bob, pair.duo_id))["stone_paper_scissors"]
        assert (mine["played"], mine["last"]["winner"], mine["last"]["summary"]) == (
            1,
            "me",
            "3\u20130",
        )
        assert (theirs["played"], theirs["last"]["winner"], theirs["last"]["summary"]) == (
            1,
            "them",
            "0\u20133",
        )
        # A second play: Bob takes it 3-1. Only the last result is shown.
        await _play(alice, bob, pair.duo_id, [("stone", "scissors"), *[("stone", "paper")] * 3])
        mine = (await _games(alice, pair.duo_id))["stone_paper_scissors"]
        theirs = (await _games(bob, pair.duo_id))["stone_paper_scissors"]
    assert mine["played"] == 2
    assert (mine["last"]["winner"], mine["last"]["summary"]) == ("them", "1\u20133")
    assert (theirs["last"]["winner"], theirs["last"]["summary"]) == ("me", "3\u20131")
    assert mine["last"]["at"]
    assert mine["last"]["score"] == {"mine": 1, "theirs": 3}
    assert theirs["last"]["score"] == {"mine": 3, "theirs": 1}


async def test_a_game_without_a_result_has_a_date_only(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "this_or_that")
        await auth.db.execute(
            update(ActivityRun)
            .where(ActivityRun.id == run["id"])
            .values(status=ActivityRunStatus.COMPLETED, completed_at=datetime.now(UTC))
        )
        await auth.db.commit()
        games = await _games(alice, pair.duo_id)
    last = games["this_or_that"]["last"]
    assert games["this_or_that"]["played"] == 1
    assert (last["winner"], last["summary"], last["score"]) == (None, None, None)
    assert last["at"]


async def test_ended_run_not_counted_and_frees_slot(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        await answered(alice, pair.duo_id, run["id"], "r1", throw("stone"))
        ended = await bob.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        assert ended.json()["status"] == "completed"
        again = await alice.post(runs_url(pair.duo_id, run["id"], "end"))
        assert again.status_code == 200
        assert (await run_of(alice, pair.duo_id, run["id"]))["status"] == "completed"
        assert await _games(alice, pair.duo_id) == {}
        fresh = await alice.post(runs_url(pair.duo_id), json={"kind": "stone_paper_scissors"})
        assert fresh.status_code == 201
        assert fresh.json()["id"] != run["id"]
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome == {"ended": {"by": str(pair.b.student.user_id)}}
    moments = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run["id"])
    )
    assert moments == 0
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
        )
    ).all()
    done = [p for p in payloads if p["runId"] == run["id"] and p["change"] == "completed"]
    assert len(done) == 1


async def test_end_idle_after_fourteen_days(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    now = datetime.now(UTC)
    async with client_of(auth, pair.a) as alice:
        stale = await start(alice, pair.duo_id, "stone_paper_scissors")
        recent = await start(alice, pair.duo_id, "book_cricket")
        for run, days in ((stale, 15), (recent, 13)):
            await auth.db.execute(
                update(ActivityRun)
                .where(ActivityRun.id == run["id"])
                .values(updated_at=now - timedelta(days=days))
            )
        await auth.db.commit()
        assert await service.end_idle(auth.db, auth.app.state.field_cipher, now) == 1
        await auth.db.commit()
        assert (await run_of(alice, pair.duo_id, stale["id"]))["status"] == "completed"
        assert (await run_of(alice, pair.duo_id, recent["id"]))["status"] != "completed"
        assert await _games(alice, pair.duo_id) == {}
        assert await service.end_idle(auth.db, auth.app.state.field_cipher, now) == 0


async def test_an_idle_end_is_nobodys(auth: AuthHarness) -> None:
    """Two weeks quiet ends a game by itself: neither the run nor its event credits
    the member who started it."""
    pair = await matched_pair(auth)
    now = datetime.now(UTC)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "never_have_i_ever")
    await auth.db.execute(
        update(ActivityRun)
        .where(ActivityRun.id == run["id"])
        .values(updated_at=now - timedelta(days=15))
    )
    await auth.db.commit()
    assert await service.end_idle(auth.db, auth.app.state.field_cipher, now) == 1
    await auth.db.commit()
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome == {"ended": {"by": None}}
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
        )
    ).all()
    done = [p for p in payloads if p["runId"] == run["id"] and p["change"] == "completed"]
    assert len(done) == 1
    assert done[0]["by"] is None


@pytest.mark.parametrize(
    ("draw", "alice_winner", "bob_winner"),
    [(False, "me", "them"), (True, "draw", "draw")],
)
async def test_last_result_names_a_winner_without_a_score(
    auth: AuthHarness, draw: bool, alice_winner: str, bob_winner: str
) -> None:
    pair = await matched_pair(auth)
    outcome = {
        "winner": None if draw else str(pair.a.student.user_id),
        "line": None if draw else [0, 1, 2],
    }
    auth.db.add(
        ActivityRun(
            match_id=uuid.UUID(pair.duo_id),
            kind=ActivityKind("tic_tac_toe"),
            started_by_id=pair.a.student.user_id,
            status=ActivityRunStatus.COMPLETED,
            completed_at=datetime.now(UTC),
            content={"order": [str(pair.a.student.user_id), str(pair.b.student.user_id)]},
            outcome=outcome,
        )
    )
    await auth.db.commit()
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        mine = (await _games(alice, pair.duo_id))["tic_tac_toe"]["last"]
        theirs = (await _games(bob, pair.duo_id))["tic_tac_toe"]["last"]
    assert (mine["winner"], mine["summary"], mine["score"]) == (alice_winner, None, None)
    assert (theirs["winner"], theirs["summary"], theirs["score"]) == (bob_winner, None, None)
    assert mine["at"]
    assert theirs["at"]


async def test_an_outcome_without_a_winner_has_no_result(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    auth.db.add(
        ActivityRun(
            match_id=uuid.UUID(pair.duo_id),
            kind=ActivityKind("rough_sketch"),
            started_by_id=pair.a.student.user_id,
            status=ActivityRunStatus.COMPLETED,
            completed_at=datetime.now(UTC),
            content={},
            outcome={"guessed": True, "tries": 2},
        )
    )
    await auth.db.commit()
    async with client_of(auth, pair.a) as alice:
        last = (await _games(alice, pair.duo_id))["rough_sketch"]
    assert last["played"] == 1
    assert last["last"]["winner"] is None
    assert last["last"]["summary"] is None
    assert last["last"]["score"] is None
    assert last["last"]["at"]
