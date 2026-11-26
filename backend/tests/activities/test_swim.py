"""Swim Team (After dark): one swimmer, two players. The run stores the seed the
lanes come from; each phone submits the distance it simulated, and the run keeps
the smaller of the two, or the one a phone submits after the other dropped. The
server refuses a distance faster than the swimmer can go (spec, Swim Team)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select, update

from app.db.models import ActivityRun
from app.modules.activities.rules import swim
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import as_member, get_duo, matched_pair

KIND = "swim_team"


def result(distance: int, ticks: int, *, dropped: bool = False) -> dict[str, Any]:
    return {"type": "swim_result", "distance": distance, "ticks": ticks, "dropped": dropped}


async def _started(auth: AuthHarness, *, backdate: bool = True) -> tuple[Any, dict[str, Any]]:
    """A Swim Team run; by default started an hour ago, so any result fits in time."""
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
    if backdate:
        await auth.db.execute(
            update(ActivityRun)
            .where(ActivityRun.id == uuid.UUID(run["id"]))
            .values(created_at=datetime.now(UTC) - timedelta(hours=1))
        )
        await auth.db.commit()
    return pair, run


async def test_a_run_carries_its_seed_and_each_ones_side(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    stored = await auth.db.scalar(select(ActivityRun).where(ActivityRun.id == uuid.UUID(run["id"])))
    assert stored is not None
    assert run["seed"] == stored.content["seed"]
    assert 0 <= run["seed"] < 2**31
    assert run["role"] == "left"  # the starter steers left
    async with client_of(auth, pair.b) as bob:
        assert (await run_of(bob, pair.duo_id, run["id"]))["role"] == "right"


async def test_a_too_far_distance_is_refused(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice:
        too_far = await send_answer(
            alice, pair.duo_id, run["id"], "result", result(swim.MAX_SPEED_PER_TICK * 900 + 1, 900)
        )
        assert too_far.status_code == 422
        assert too_far.json()["fields"] == {"distance": "too_far"}
        fine = await send_answer(
            alice, pair.duo_id, run["id"], "result", result(swim.MAX_SPEED_PER_TICK * 900, 900)
        )
    assert fine.status_code == 201


@pytest.mark.parametrize(
    "body",
    [
        result(-1, 10),
        result(10, -1),
        result(10, 54_001),
        {"type": "swim_result", "distance": 10},
    ],
)
async def test_out_of_range_results_are_a_422(auth: AuthHarness, body: dict[str, Any]) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice:
        refused = await send_answer(alice, pair.duo_id, run["id"], "result", body)
    assert refused.status_code == 422


async def test_two_results_complete_with_the_smaller(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        waiting = await answered(alice, pair.duo_id, run["id"], "result", result(212_400, 3000))
        assert waiting["status"] == "waitingForPartner"
        assert waiting["distance"] is None
        done = await answered(bob, pair.duo_id, run["id"], "result", result(212_000, 3000))
    assert done["status"] == "completed"
    assert done["distance"] == 212_000


async def test_one_dropped_result_completes_it(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice:
        done = await answered(
            alice, pair.duo_id, run["id"], "result", result(80_000, 1600, dropped=True)
        )
    assert done["status"] == "completed"
    assert done["distance"] == 80_000


async def test_last_result_reads_metres_together(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await answered(alice, pair.duo_id, run["id"], "result", result(212_700, 3000))
        await answered(bob, pair.duo_id, run["id"], "result", result(212_700, 3000))
    as_member(auth, pair.b)
    last = (await get_duo(auth, pair.duo_id)).json()["games"][KIND]["last"]
    assert (last["winner"], last["summary"]) == (None, "212 m together")


async def test_only_its_members_submit_and_only_as_result(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice:
        wrong_key = await send_answer(alice, pair.duo_id, run["id"], "r1", result(10, 10))
        assert wrong_key.json()["fields"] == {"roundKey": "unknown"}
        wrong_type = await send_answer(
            alice, pair.duo_id, run["id"], "result", {"type": "move", "at": 1}
        )
    assert wrong_type.status_code == 422


def test_the_speed_limit_is_the_apps_simulation() -> None:
    """The server refuses what the app's simulation can't do: the two must agree."""
    import re
    from pathlib import Path

    app = (
        Path(__file__).resolve().parents[3] / "frontend" / "src" / "lib" / "games" / "swim.ts"
    ).read_text(encoding="utf-8")

    def constant(name: str) -> int:
        found = re.search(rf"export const {name} = (\d+);", app)
        assert found is not None, name
        return int(found.group(1))

    assert constant("MAX_SPEED_PER_TICK") == swim.MAX_SPEED_PER_TICK
    assert constant("TICKS_PER_SECOND") == swim.TICKS_PER_SECOND


async def test_a_swim_cant_be_longer_than_the_time_since_it_began(auth: AuthHarness) -> None:
    """A modified phone can't post a long swim the moment the run starts."""
    pair, run = await _started(auth, backdate=False)
    async with client_of(auth, pair.a) as alice:
        forged = await send_answer(
            alice, pair.duo_id, run["id"], "result", result(5_000_000, 54_000, dropped=True)
        )
    assert forged.status_code == 422
    assert forged.json()["fields"] == {"ticks": "too_many"}
