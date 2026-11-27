"""Egg Race (After dark): the same 12 x 16 maze for both, played alone. The server
makes the maze from a stored seed, replays each member's moves on it, and refuses
a path through a wall, a path that stops short, and an impossible time (spec,
Egg Race; plan D6, D9)."""

from __future__ import annotations

import uuid
from collections import deque
from typing import Any

import pytest
from sqlalchemy import select

from app.db.models import ActivityRun
from app.modules.activities.rules import race
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import as_member, get_duo, matched_pair

KIND = "egg_race"
STEPS = {"U": (0, -1, 1), "R": (1, 0, 2), "D": (0, 1, 4), "L": (-1, 0, 8)}


def cells(walls: str) -> list[int]:
    return [int(digit, 16) for digit in walls]


def solution(walls: str) -> str:
    """The shortest path from the start to the egg, as moves (BFS)."""
    grid = cells(walls)
    start, egg = race.START, race.EGG
    came: dict[tuple[int, int], tuple[tuple[int, int], str] | None] = {start: None}
    queue = deque([start])
    while queue:
        x, y = queue.popleft()
        for move, (dx, dy, wall) in STEPS.items():
            if grid[y * race.COLS + x] & wall:
                continue
            nxt = (x + dx, y + dy)
            if nxt not in came:
                came[nxt] = ((x, y), move)
                queue.append(nxt)
    path, at = [], egg
    while came[at] is not None:
        prev, move = came[at]  # type: ignore[misc]
        path.append(move)
        at = prev
    return "".join(reversed(path))


def run_answer(moves: str, time_ms: int) -> dict[str, Any]:
    return {"type": "race", "moves": moves, "timeMs": time_ms}


def test_the_same_seed_gives_the_same_maze() -> None:
    assert race.generate(12345) == race.generate(12345)
    assert race.generate(12345) != race.generate(54321)
    assert len(race.generate(1)) == race.COLS * race.ROWS


def test_every_cell_is_reachable_and_the_outer_walls_are_closed() -> None:
    for seed in (1, 2, 3, 2**31 - 1):
        grid = cells(race.generate(seed))
        for x in range(race.COLS):
            assert grid[x] & 1, "top"
            assert grid[(race.ROWS - 1) * race.COLS + x] & 4, "bottom"
        for y in range(race.ROWS):
            assert grid[y * race.COLS] & 8, "left"
            assert grid[y * race.COLS + race.COLS - 1] & 2, "right"
        seen = {(0, 0)}
        queue = deque([(0, 0)])
        while queue:
            x, y = queue.popleft()
            for dx, dy, wall in STEPS.values():
                if not grid[y * race.COLS + x] & wall and (x + dx, y + dy) not in seen:
                    seen.add((x + dx, y + dy))
                    queue.append((x + dx, y + dy))
        assert len(seen) == race.COLS * race.ROWS


def test_walls_agree_on_both_sides_of_an_edge() -> None:
    grid = cells(race.generate(99))
    for y in range(race.ROWS):
        for x in range(race.COLS):
            here = grid[y * race.COLS + x]
            if x + 1 < race.COLS:
                assert bool(here & 2) == bool(grid[y * race.COLS + x + 1] & 8)
            if y + 1 < race.ROWS:
                assert bool(here & 4) == bool(grid[(y + 1) * race.COLS + x] & 1)


def test_replay_follows_the_walls() -> None:
    walls = race.generate(7)
    assert race.replay(walls, solution(walls)) == race.EGG
    assert race.replay(walls, "U") is None  # the outer wall


async def _started(auth: AuthHarness) -> tuple[Any, dict[str, Any]]:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
    return pair, run


async def test_a_run_carries_its_maze(auth: AuthHarness) -> None:
    _pair, run = await _started(auth)
    stored = await auth.db.scalar(select(ActivityRun).where(ActivityRun.id == uuid.UUID(run["id"])))
    assert stored is not None
    assert run["walls"] == stored.content["walls"] == race.generate(stored.content["seed"])
    assert (run["cols"], run["rows"], run["start"], run["egg"]) == (12, 16, [0, 0], [11, 15])
    assert "seed" not in run


async def test_a_path_that_reaches_the_egg_is_accepted(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    moves = solution(run["walls"])
    async with client_of(auth, pair.a) as alice:
        done = await answered(
            alice, pair.duo_id, run["id"], "run", run_answer(moves, 40 * len(moves))
        )
    assert done["mine"] == {"moves": moves, "timeMs": 40 * len(moves)}
    assert done["status"] == "waitingForPartner"


@pytest.mark.parametrize(
    ("spoil", "reason"),
    [
        (lambda moves: "U" + moves, "through_wall"),
        (lambda moves: moves[:-1], "doesnt_reach"),
    ],
)
async def test_a_bad_path_is_refused(auth: AuthHarness, spoil: Any, reason: str) -> None:
    pair, run = await _started(auth)
    moves = spoil(solution(run["walls"]))
    async with client_of(auth, pair.a) as alice:
        refused = await send_answer(alice, pair.duo_id, run["id"], "run", run_answer(moves, 60_000))
    assert refused.status_code == 422, refused.text
    assert refused.json()["fields"] == {"moves": reason}


async def test_under_25_ms_a_move_is_refused(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    moves = solution(run["walls"])
    async with client_of(auth, pair.a) as alice:
        refused = await send_answer(
            alice, pair.duo_id, run["id"], "run", run_answer(moves, 25 * len(moves) - 1)
        )
        assert refused.json()["fields"] == {"timeMs": "too_fast"}
        ok = await send_answer(
            alice, pair.duo_id, run["id"], "run", run_answer(moves, 25 * len(moves))
        )
    assert ok.status_code == 201


@pytest.mark.parametrize("moves", ["R" * 769, "RX", "", "r"])
async def test_more_than_768_moves_or_another_letter_is_a_422(
    auth: AuthHarness, moves: str
) -> None:
    pair, run = await _started(auth)
    async with client_of(auth, pair.a) as alice:
        refused = await send_answer(alice, pair.duo_id, run["id"], "run", run_answer(moves, 60_000))
    assert refused.status_code == 422


async def test_the_partners_time_is_sealed_until_both_finish(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    moves = solution(run["walls"])
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await answered(alice, pair.duo_id, run["id"], "run", run_answer(moves, 38_000))
        waiting = await run_of(bob, pair.duo_id, run["id"])
        assert waiting["theirs"] is None
        assert waiting["partnerFinished"] is True
        assert str(38_000) not in str(waiting)
        both = await answered(bob, pair.duo_id, run["id"], "run", run_answer(moves, 41_200))
    assert both["status"] == "completed"
    assert both["theirs"] == {"moves": moves, "timeMs": 38_000}
    assert both["winner"] == "them"


async def test_the_faster_time_wins_and_equal_is_a_draw(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    moves = solution(run["walls"])
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await answered(alice, pair.duo_id, run["id"], "run", run_answer(moves, 30_000))
        done = await answered(bob, pair.duo_id, run["id"], "run", run_answer(moves, 30_000))
    assert done["winner"] == "draw"


async def test_last_result_reads_seconds_viewer_first(auth: AuthHarness) -> None:
    pair, run = await _started(auth)
    moves = solution(run["walls"])
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await answered(alice, pair.duo_id, run["id"], "run", run_answer(moves, 38_000))
        await answered(bob, pair.duo_id, run["id"], "run", run_answer(moves, 41_260))
    as_member(auth, pair.a)
    last = (await get_duo(auth, pair.duo_id)).json()["games"][KIND]["last"]
    assert (last["winner"], last["summary"]) == ("me", "38.0 s to 41.3 s")
    as_member(auth, pair.b)
    last = (await get_duo(auth, pair.duo_id)).json()["games"][KIND]["last"]
    assert (last["winner"], last["summary"]) == ("them", "41.3 s to 38.0 s")


def test_the_apps_maze_fixture_is_the_servers() -> None:
    """The app's maze tests read a maze this server made; it must still be the one."""
    import json
    from pathlib import Path

    fixture = json.loads(
        (
            Path(__file__).resolve().parents[3]
            / "frontend"
            / "src"
            / "lib"
            / "games"
            / "maze.fixture.json"
        ).read_text(encoding="utf-8")
    )
    assert fixture["walls"] == race.generate(fixture["seed"])
    assert (fixture["cols"], fixture["rows"]) == (race.COLS, race.ROWS)
    assert race.replay(fixture["walls"], fixture["solution"]) == race.EGG
