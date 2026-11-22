"""Stone Paper Scissors: rounds one at a time, first to three, nine at most."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from sqlalchemy import func, select

from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, OutboxEvent
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


def throw(value: str) -> dict[str, Any]:
    return {"type": "throw", "throw": value}


async def _moments(auth: AuthHarness, run_id: str) -> int:
    count = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run_id)
    )
    return int(count or 0)


async def _changes(auth: AuthHarness, run_id: str, change: str) -> int:
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
        )
    ).all()
    return sum(1 for p in payloads if p["runId"] == run_id and p["change"] == change)


async def _round(
    alice: httpx.AsyncClient,
    bob: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    n: int,
    a: str,
    b: str,
) -> dict[str, Any]:
    await answered(alice, duo_id, run_id, f"r{n}", throw(a))
    return await answered(bob, duo_id, run_id, f"r{n}", throw(b))


async def test_sps_round_reveals_and_scores(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        assert run["kind"] == "stone_paper_scissors"
        assert run["rounds"] == []
        await answered(alice, pair.duo_id, run["id"], "r1", throw("stone"))
        sealed = await run_of(alice, pair.duo_id, run["id"])
        seen = await run_of(bob, pair.duo_id, run["id"])
        assert sealed["sealed"] == "stone"
        assert sealed["rounds"] == []
        assert sealed["status"] == "waitingForPartner"
        assert seen["partnerThrew"] is True
        assert seen["sealed"] is None
        assert seen["rounds"] == []
        await answered(bob, pair.duo_id, run["id"], "r1", throw("scissors"))
        mine = await run_of(alice, pair.duo_id, run["id"])
        theirs = await run_of(bob, pair.duo_id, run["id"])
    assert mine["rounds"] == [{"mine": "stone", "theirs": "scissors", "winner": "me"}]
    assert theirs["rounds"] == [{"mine": "scissors", "theirs": "stone", "winner": "them"}]
    assert mine["score"] == {"mine": 1, "theirs": 0}
    assert mine["winner"] is None
    assert mine["sealed"] is None
    assert mine["partnerThrew"] is False


async def test_sps_tie_round_does_not_score(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        body = await _round(alice, bob, pair.duo_id, run["id"], 1, "paper", "paper")
        assert body["rounds"] == [{"mine": "paper", "theirs": "paper", "winner": None}]
        assert body["score"] == {"mine": 0, "theirs": 0}
        assert body["status"] == "inProgress"
        # The next round is open.
        assert (
            await send_answer(alice, pair.duo_id, run["id"], "r2", throw("stone"))
        ).status_code == 201


async def test_sps_first_to_three_completes(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        await _round(alice, bob, pair.duo_id, run["id"], 1, "stone", "scissors")
        await _round(alice, bob, pair.duo_id, run["id"], 2, "stone", "paper")
        await _round(alice, bob, pair.duo_id, run["id"], 3, "paper", "stone")
        done = await _round(alice, bob, pair.duo_id, run["id"], 4, "scissors", "paper")
        assert done["status"] == "completed"
        assert done["score"] == {"mine": 1, "theirs": 3}  # bob answered last
        assert done["winner"] == "them"
        refused = await send_answer(alice, pair.duo_id, run["id"], "r5", throw("stone"))
    assert refused.status_code == 409
    assert refused.json()["code"] == "run_closed"
    assert await _moments(auth, run["id"]) == 1
    assert await _changes(auth, run["id"], "revealed") == 4
    assert await _changes(auth, run["id"], "completed") == 1
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome == {
        "winner": str(pair.a.student.user_id),
        "score": {str(pair.a.student.user_id): 3, str(pair.b.student.user_id): 1},
    }


async def test_sps_nine_rounds_cap_draw(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    # Each takes two rounds, the other seven tie: nobody reaches three.
    plan = [("stone", "scissors")] * 2 + [("stone", "paper")] * 2 + [("paper", "paper")] * 5
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        body: dict[str, Any] = {}
        for n, (a, b) in enumerate(plan, start=1):
            body = await _round(alice, bob, pair.duo_id, run["id"], n, a, b)
        final = await run_of(alice, pair.duo_id, run["id"])
    assert len(body["rounds"]) == 9
    assert final["score"] == {"mine": 2, "theirs": 2}
    assert final["status"] == "completed"
    assert final["winner"] == "draw"
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome is not None
    assert row.outcome["winner"] is None


async def test_sps_only_current_round_answerable(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        response = await send_answer(alice, pair.duo_id, run["id"], "r2", throw("stone"))
    assert response.status_code == 422
    assert response.json()["fields"] == {"roundKey": "unknown"}


async def test_sps_retry_same_command_returns_run(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        first = await send_answer(alice, pair.duo_id, run["id"], "r1", throw("stone"), "cmd-aaaa-1")
        await answered(bob, pair.duo_id, run["id"], "r1", throw("paper"))
        again = await send_answer(alice, pair.duo_id, run["id"], "r1", throw("stone"), "cmd-aaaa-1")
    assert first.status_code == 201
    assert again.status_code == 200
    assert again.json()["id"] == run["id"]
    assert len(again.json()["rounds"]) == 1


async def test_both_start_sps_at_once_get_one_run(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        runs = await asyncio.gather(
            start(alice, pair.duo_id, "stone_paper_scissors"),
            start(bob, pair.duo_id, "stone_paper_scissors"),
        )
    assert runs[0]["id"] == runs[1]["id"]


async def test_sps_stale_thrown_round_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        await _round(alice, bob, pair.duo_id, run["id"], 1, "stone", "scissors")
        again = await send_answer(alice, pair.duo_id, run["id"], "r1", throw("paper"))
        ahead = await send_answer(alice, pair.duo_id, run["id"], "r3", throw("paper"))
    assert again.status_code == 409
    assert again.json()["code"] == "already_answered"
    assert ahead.status_code == 422
    assert ahead.json()["code"] == "answer_invalid"
    assert ahead.json()["fields"] == {"roundKey": "unknown"}
    thrown = await auth.db.scalar(
        select(func.count())
        .select_from(ActivityAnswer)
        .where(
            ActivityAnswer.run_id == run["id"],
            ActivityAnswer.user_id == pair.a.student.user_id,
            ActivityAnswer.round_key == "r1",
        )
    )
    assert thrown == 1


async def test_sps_simultaneous_final_throws_complete_once(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "stone_paper_scissors")
        await _round(alice, bob, pair.duo_id, run["id"], 1, "stone", "scissors")
        await _round(alice, bob, pair.duo_id, run["id"], 2, "paper", "stone")
        responses = await asyncio.gather(
            send_answer(alice, pair.duo_id, run["id"], "r3", throw("scissors")),
            send_answer(bob, pair.duo_id, run["id"], "r3", throw("paper")),
        )
        final = await run_of(alice, pair.duo_id, run["id"])
    assert [r.status_code for r in responses] == [201, 201]
    assert final["status"] == "completed"
    assert final["winner"] == "me"
    assert await _moments(auth, run["id"]) == 1
    assert await _changes(auth, run["id"], "completed") == 1
    await auth.db.rollback()
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome is not None
    assert row.outcome["winner"] == str(pair.a.student.user_id)
