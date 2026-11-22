"""The Duo's run list survives one run whose view can't be built: that run is left out
(and logged, never with an answer), the rest of the page stays as it was, and the run on
its own is still an error."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import ActivityRun
from app.modules.activities import rules
from app.modules.activities.schemas import RunOut
from tests.activities.conftest import answered, runs_url, start, text
from tests.auth.conftest import AuthHarness, open_harness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

SECRET = "Moonlit-ferris-4b7e roof"
WAVE_1 = (
    "who_more_likely",
    "never_have_i_ever",
    "stone_paper_scissors",
    "name_place_animal_thing",
    "book_cricket",
)


def _broken(monkeypatch: pytest.MonkeyPatch, run_id: str) -> None:
    """The view of ``run_id`` raises, as a lookup on one of its answers would."""
    real = rules.view

    def view(run: ActivityRun, *rest: Any) -> RunOut:
        if str(run.id) == run_id:
            raise KeyError(SECRET)
        return real(run, *rest)

    monkeypatch.setattr(rules, "view", view)


async def test_a_run_whose_view_fails_is_left_out_of_the_list_and_logged_once(
    db_engine: AsyncEngine,
    media_bucket: str,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async for auth in open_harness(db_engine):
        pair = await matched_pair(auth)
        async with client_of(auth, pair.a) as alice:
            broken = await start(alice, pair.duo_id, "our_questions")
            await answered(alice, pair.duo_id, broken["id"], "answer", text(SECRET))
            others = {
                (await start(alice, pair.duo_id, kind))["id"]: kind
                for kind in ("this_or_that", *WAVE_1)
            }
            capsys.readouterr()
            _broken(monkeypatch, broken["id"])

            listing = await alice.get(runs_url(pair.duo_id))
            assert listing.status_code == 200, listing.text
            assert {run["id"]: run["kind"] for run in listing.json()["items"]} == others

            output = capsys.readouterr()
    logs = output.out + output.err
    failed = [
        line
        for line in (json.loads(raw) for raw in output.out.splitlines() if raw.startswith("{"))
        if line.get("event") == "activity_run_view_failed"
    ]
    assert len(failed) == 1, logs
    assert failed[0]["level"] == "warning"
    assert (failed[0]["run_id"], failed[0]["kind"]) == (broken["id"], "our_questions")
    assert SECRET not in logs


async def test_a_left_out_run_keeps_the_page_boundary(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        newest = await start(alice, pair.duo_id, "this_or_that")
        middle = await start(alice, pair.duo_id, "our_questions")
        oldest = await start(alice, pair.duo_id, "book_cricket")
        now = datetime.now(UTC)
        for minutes, run in enumerate((newest, middle, oldest), start=1):
            await auth.db.execute(
                update(ActivityRun)
                .where(ActivityRun.id == run["id"])
                .values(updated_at=now - timedelta(minutes=minutes))
            )
        await auth.db.commit()

        async def page(limit: int, status: str | None = None) -> list[str]:
            params: dict[str, str | int] = {"limit": limit}
            if status is not None:
                params["status"] = status
            response = await alice.get(runs_url(pair.duo_id), params=params)
            assert response.status_code == 200, response.text
            return [run["id"] for run in response.json()["items"]]

        assert await page(2) == [newest["id"], middle["id"]]
        _broken(monkeypatch, middle["id"])
        # The page is still the two most recent runs, less the one left out: the next
        # run isn't pulled in, and nothing moves or repeats.
        assert await page(2) == [newest["id"]]
        assert await page(2, "open") == [newest["id"]]
        assert await page(3) == [newest["id"], oldest["id"]]
        assert await page(1) == [newest["id"]]


async def test_a_run_whose_view_fails_is_still_an_error_on_its_own(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        broken = await start(alice, pair.duo_id, "our_questions")
        _broken(monkeypatch, broken["id"])
        alone = await alice.get(runs_url(pair.duo_id, broken["id"]))
        assert (alone.status_code, alone.json()["code"]) == (500, "internal_error")
        resumed = await alice.post(runs_url(pair.duo_id), json={"kind": "our_questions"})
        assert resumed.status_code == 500
