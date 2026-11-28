"""Starting a game stays cheap however long a Duo has played: the content picker reads
only the recent runs it uses, and a Duo can start only so many games a day."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.core.rate_limit import Limit
from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun
from app.modules.activities import service
from app.modules.activities.content import CONTENT, PRIVATE
from app.modules.activities.rules import dots, petals, sketch, truth, ttt
from tests.activities.conftest import runs_url, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import Pair, matched_pair


async def _history(auth: AuthHarness, pair: Pair, kind: ActivityKind, count: int) -> list[str]:
    """``count`` finished runs of ``kind``, a minute apart, oldest first; each has its
    number in its content so a test can tell which ones a picker was handed."""
    base = datetime.now(UTC) - timedelta(days=2)
    starter = pair.a.student.user_id
    other = pair.b.student.user_id
    markers: list[str] = []
    for n in range(count):
        marker = f"run-{n}"
        markers.append(marker)
        auth.db.add(
            ActivityRun(
                id=uuid.uuid4(),
                match_id=uuid.UUID(pair.duo_id),
                kind=kind,
                status=ActivityRunStatus.COMPLETED,
                started_by_id=starter,
                content={"marker": marker, "order": [str(starter), str(other)]},
                created_at=base + timedelta(minutes=n),
                completed_at=base + timedelta(minutes=n),
            )
        )
    await auth.db.commit()
    return markers


# What each picker needs: Tic-tac-toe only the last game (who went first); Petals,
# Rough Sketch and Truth or Dare as many recent runs as it takes to use the pool up.
WINDOWS: dict[str, tuple[Any, int]] = {
    "tic_tac_toe": (ttt, 1),
    "petals": (petals, math.ceil(len(PRIVATE.petals_words) / CONTENT.petals_offers)),
    "rough_sketch": (sketch, len(PRIVATE.sketch_words)),
    "truth_or_dare": (
        truth,
        math.ceil(max(len(PRIVATE.truths), len(PRIVATE.dares)) / truth.TURNS),
    ),
}


@pytest.mark.parametrize("kind", sorted(WINDOWS))
async def test_a_new_game_reads_only_the_recent_runs_its_picker_uses(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch, kind: str
) -> None:
    module, window = WINDOWS[kind]
    pair = await matched_pair(auth)
    if kind == "truth_or_dare":
        await both_on(auth, pair)
    markers = await _history(auth, pair, ActivityKind(kind), window + 25)
    handed: list[list[str]] = []
    real = module.new_content

    def spy(*args: Any, **kwargs: Any) -> dict[str, Any]:
        handed.append([str(content.get("marker")) for content in args[2]])
        # Tic-tac-toe reads the order it was handed; the others get no history (the
        # fake runs aren't real content).
        picked: dict[str, Any] = (
            real(*args, **kwargs) if kind == "tic_tac_toe" else real(args[0], args[1], [], **kwargs)
        )
        return picked

    monkeypatch.setattr(module, "new_content", spy)
    async with client_of(auth, pair.a) as alice:
        await start(alice, pair.duo_id, kind)
    # The latest `window` runs, oldest first, and nothing older.
    assert handed == [markers[-window:]]


async def test_games_without_history_read_none(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    await _history(auth, pair, ActivityKind.DOTS_AND_BOXES, 5)
    handed: list[int] = []
    real = dots.new_content

    def spy(*args: Any, **kwargs: Any) -> dict[str, Any]:
        handed.append(len(args[2]))
        return real(*args, **kwargs)

    monkeypatch.setattr(dots, "new_content", spy)
    async with client_of(auth, pair.a) as alice:
        await start(alice, pair.duo_id, "dots_and_boxes")
    assert handed == [0]


async def test_a_duo_can_start_only_so_many_games_a_day(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """On every plan, unlimited ones too: start and end, over and over, stops."""
    assert service.DUO_DAILY_START_LIMIT.max_hits == 200
    assert service.DUO_DAILY_START_LIMIT.window_seconds == 24 * 60 * 60
    monkeypatch.setattr(
        service, "DUO_DAILY_START_LIMIT", Limit("activity-start-duo-day", 2, 24 * 60 * 60)
    )
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        for client in (alice, bob):
            run = await start(client, pair.duo_id, "tic_tac_toe")
            ended = await client.post(runs_url(pair.duo_id, run["id"], "end"))
            assert ended.status_code == 200, ended.text
        # The Duo's allowance, not one member's: Bob's start counted too.
        refused = await alice.post(runs_url(pair.duo_id), json={"kind": "tic_tac_toe"})
        assert refused.status_code == 429
        assert refused.json()["code"] == "rate_limited"
        # Any game: it's the Duo's starts that are counted, not one kind's.
        other_kind = await alice.post(runs_url(pair.duo_id), json={"kind": "dots_and_boxes"})
        assert other_kind.status_code == 429


async def test_resuming_an_open_game_is_never_refused_by_the_daily_cap(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        service, "DUO_DAILY_START_LIMIT", Limit("activity-start-duo-day", 1, 24 * 60 * 60)
    )
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "tic_tac_toe")
        again = await bob.post(runs_url(pair.duo_id), json={"kind": "tic_tac_toe"})
        assert again.status_code == 200, again.text
        assert again.json()["id"] == run["id"]


async def test_someone_outside_the_duo_cant_spend_its_daily_starts(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        service, "DUO_DAILY_START_LIMIT", Limit("activity-start-duo-day", 1, 24 * 60 * 60)
    )
    pair = await matched_pair(auth)
    other = await matched_pair(auth)
    async with client_of(auth, other.a) as outsider:
        refused = await outsider.post(runs_url(pair.duo_id), json={"kind": "tic_tac_toe"})
        assert refused.status_code == 404
    async with client_of(auth, pair.a) as alice:
        await start(alice, pair.duo_id, "tic_tac_toe")
