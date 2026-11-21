"""Book Cricket: the last digit of a left page is the ball; the starter bats, the other chases.

The service draws pages with ``secrets.randbelow``; these tests replace the ``secrets``
the service sees with one whose ``randbelow`` plays a script of last digits."""

from __future__ import annotations

import secrets
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select

from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, OutboxEvent
from app.modules.activities import service
from app.modules.activities.rules import cricket
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

BALL = {"type": "ball"}
MAX_BALLS = 16


def _draw(digit: int) -> int:
    """The ``randbelow(199)`` value that opens page ``100 + digit`` (last digit ``digit``)."""
    return (100 + digit - 2) // 2


@pytest.fixture
def digits(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """Append last digits here; each ball the service draws takes the next one."""
    script: list[int] = []

    def randbelow(n: int) -> int:
        assert n == 199
        return _draw(script.pop(0))

    monkeypatch.setattr(
        service, "secrets", SimpleNamespace(randbelow=randbelow, SystemRandom=secrets.SystemRandom)
    )
    return script


async def _ball(client: httpx.AsyncClient, duo_id: str, run_id: str, n: int) -> dict[str, Any]:
    return await answered(client, duo_id, run_id, f"b{n}", BALL)


async def _count(auth: AuthHarness, model: Any, *where: Any) -> int:
    await auth.db.rollback()
    return int(await auth.db.scalar(select(func.count()).select_from(model).where(*where)) or 0)


def test_ball_of_digits() -> None:
    assert cricket.ball_of(10) == ("out", 0)
    assert cricket.ball_of(142) == ("runs", 2)
    assert cricket.ball_of(34) == ("runs", 4)
    assert cricket.ball_of(396) == ("runs", 6)
    assert cricket.ball_of(78) == ("noBall", 1)


async def test_cricket_rolls_once_and_retry_keeps_page(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Page 146 (rand 72) the first time, and never a different page for the same command.
    rolls = iter([72, 10, 10])
    monkeypatch.setattr(
        service, "secrets", SimpleNamespace(randbelow=lambda n: next(rolls), SystemRandom=None)
    )
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "book_cricket")
        first = await send_answer(alice, pair.duo_id, run["id"], "b1", BALL, "cmd-same-0001")
        again = await send_answer(alice, pair.duo_id, run["id"], "b1", BALL, "cmd-same-0001")
        shown = await run_of(alice, pair.duo_id, run["id"])
    assert first.status_code == 201
    assert again.status_code == 200
    assert shown["innings"][0]["balls"] == [{"page": 146, "result": "runs", "runs": 6}]
    assert again.json()["innings"][0]["balls"] == shown["innings"][0]["balls"]
    assert await _count(auth, ActivityAnswer, ActivityAnswer.run_id == run["id"]) == 1


async def test_cricket_other_member_cannot_bat(auth: AuthHarness, digits: list[int]) -> None:
    digits.extend([2])
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "book_cricket")
        assert (await run_of(alice, pair.duo_id, run["id"]))["status"] == "inProgress"
        assert (await run_of(bob, pair.duo_id, run["id"]))["status"] == "waitingForPartner"
        refused = await send_answer(bob, pair.duo_id, run["id"], "b1", BALL)
        await _ball(alice, pair.duo_id, run["id"], 1)
    assert refused.status_code == 409
    assert refused.json()["code"] == "not_your_part"


async def test_cricket_innings_ends_on_out_then_chase(auth: AuthHarness, digits: list[int]) -> None:
    digits.extend([4, 6, 0, 2, 0])  # Alice 4+6 then out: 10; Bob 2 then out: 2
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "book_cricket")
        rid = run["id"]
        for n in (1, 2, 3):
            await _ball(alice, pair.duo_id, rid, n)
        mid = await run_of(bob, pair.duo_id, rid)
        assert mid["batting"] == "me"
        assert mid["target"] == 11
        assert mid["status"] == "inProgress"
        assert mid["innings"][0] == {
            "batter": "them",
            "balls": [
                {"page": 104, "result": "runs", "runs": 4},
                {"page": 106, "result": "runs", "runs": 6},
                {"page": 100, "result": "out", "runs": 0},
            ],
            "total": 10,
            "legalBalls": 3,  # the out ball is a ball, as on the scorecard
            "out": True,
            "done": True,
        }
        assert (await send_answer(alice, pair.duo_id, rid, "b4", BALL)).status_code == 409
        await _ball(bob, pair.duo_id, rid, 1)
        await _ball(bob, pair.duo_id, rid, 2)
        final = await run_of(alice, pair.duo_id, rid)
        theirs = await run_of(bob, pair.duo_id, rid)
    assert final["status"] == "completed"
    assert final["batting"] is None
    assert final["winner"] == "me"
    assert theirs["winner"] == "them"
    assert [i["total"] for i in final["innings"]] == [10, 2]
    assert await _count(auth, DuoMoment, DuoMoment.run_id == rid) == 1
    await auth.db.rollback()
    done = [
        p
        for p in (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        if p["runId"] == rid and p["change"] == "completed"
    ]
    assert len(done) == 1
    stored = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == rid))).one()
    assert stored.outcome == {
        "winner": str(pair.a.student.user_id),
        "score": {str(pair.a.student.user_id): 10, str(pair.b.student.user_id): 2},
    }


async def test_cricket_chase_ends_when_target_passed(auth: AuthHarness, digits: list[int]) -> None:
    # Alice 6, 6, then out: 12 (target 13). Bob 6, 6, 4 = 16 passes it on his third ball.
    digits.extend([6, 6, 0, 6, 6, 4])
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "book_cricket")
        for n in (1, 2, 3):
            await _ball(alice, pair.duo_id, run["id"], n)
        for n in (1, 2):
            shown = await _ball(bob, pair.duo_id, run["id"], n)
            assert shown["status"] == "inProgress"
        shown = await _ball(bob, pair.duo_id, run["id"], 3)
    assert shown["status"] == "completed"
    assert shown["target"] == 13
    assert shown["innings"][1]["total"] == 16
    assert shown["innings"][1]["out"] is False
    assert shown["innings"][1]["done"] is True
    assert shown["winner"] == "me"


async def test_cricket_no_ball_does_not_count_and_cap_16(
    auth: AuthHarness, digits: list[int]
) -> None:
    digits.extend([8] * MAX_BALLS)  # sixteen no-balls: 16 runs, no legal ball, then the cap
    digits.extend([0])  # Bob is out at once
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "book_cricket")
        rid = run["id"]
        for n in range(1, MAX_BALLS):
            shown = await _ball(alice, pair.duo_id, rid, n)
            assert shown["innings"][0]["done"] is False
            assert shown["innings"][0]["legalBalls"] == 0
        shown = await _ball(alice, pair.duo_id, rid, MAX_BALLS)
        first = shown["innings"][0]
        assert (first["total"], first["legalBalls"], first["done"]) == (MAX_BALLS, 0, True)
        assert len(first["balls"]) == MAX_BALLS
        assert first["balls"][0] == {"page": 108, "result": "noBall", "runs": 1}
        assert shown["batting"] == "them"
        await _ball(bob, pair.duo_id, rid, 1)


def test_the_out_ball_is_a_legal_ball_and_a_no_ball_is_not() -> None:
    """A wicket uses up a ball, as in cricket; only a no-ball doesn't. It changes what the
    scorecard counts, never when an innings ends: an out ends it either way."""
    state = cricket.innings_of([104, 108, 106, 100], legal=6, max_balls=16, target=None)
    assert (state.legal_balls, state.total, state.out, state.done) == (3, 11, True, True)
    # Out on what would be the sixth ball: done, six balls bowled.
    state = cricket.innings_of([102] * 5 + [100], legal=6, max_balls=16, target=None)
    assert (state.legal_balls, state.out, state.done) == (6, True, True)
    # The cap still counts every page, no-balls included.
    state = cricket.innings_of([108] * 16, legal=6, max_balls=16, target=None)
    assert (state.legal_balls, state.total, state.done) == (0, 16, True)


async def test_cricket_innings_ends_after_six_legal_balls(
    auth: AuthHarness, digits: list[int]
) -> None:
    digits.extend([2, 8, 2, 2, 8, 2, 2, 2])  # six legal balls, two no-balls among them
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "book_cricket")
        for n in range(1, 8):
            shown = await _ball(alice, pair.duo_id, run["id"], n)
            assert shown["innings"][0]["done"] is False
        shown = await _ball(alice, pair.duo_id, run["id"], 8)
    first = shown["innings"][0]
    assert (first["legalBalls"], first["total"], first["done"]) == (6, 14, True)
    assert shown["batting"] == "them"


async def test_cricket_ball_after_run_complete_refused(
    auth: AuthHarness, digits: list[int]
) -> None:
    digits.extend([0, 0])  # both out for nothing: a draw
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "book_cricket")
        await _ball(alice, pair.duo_id, run["id"], 1)
        shown = await _ball(bob, pair.duo_id, run["id"], 1)
        late = await send_answer(alice, pair.duo_id, run["id"], "b2", BALL)
    assert shown["status"] == "completed"
    assert shown["winner"] == "draw"
    assert late.status_code == 409
    assert late.json()["code"] == "run_closed"
