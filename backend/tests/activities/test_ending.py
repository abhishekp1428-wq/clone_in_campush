"""Ending a game (End game, or two weeks quiet): it never shows a sealed answer, never
throws away a result you both made, never counts as played, and the sweep goes in
batches."""

from __future__ import annotations

import random
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update

from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun, DuoMoment
from app.modules.activities import service
from tests.activities.conftest import answered, choice, run_of, runs_url, start, text
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed

PICKS = {"type": "hangout", "where": ["Coffee"], "mood": ["Chill"], "when": ["Evening"]}

# The kinds revealed together, each with the one answer it takes (round key, answer)
# and the field of the other's answer in the run.
SINGLE_ANSWER: dict[str, tuple[str, dict[str, Any]]] = {
    "our_questions": ("answer", text("Sunsets from the hostel roof.")),
    "campus_memory": ("answer", text("The first night of the fest.")),
    "first_hangout": ("picks", PICKS),
    "song_swap": ("pick", {"type": "track", "trackId": "trk-chai-2am"}),
}


async def _ended_by_bob(
    alice: httpx.AsyncClient, bob: httpx.AsyncClient, duo_id: str, kind: str
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Alice answers; Bob ends it. (The run as started, Bob's response.)"""
    key, answer = SINGLE_ANSWER[kind]
    run = await start(alice, duo_id, kind)
    await answered(alice, duo_id, run["id"], key, answer)
    ended = await bob.post(runs_url(duo_id, run["id"], "end"))
    assert ended.status_code == 200, ended.text
    return run, ended.json()


async def _left_quiet(auth: AuthHarness, run_id: str, days: int = 15) -> None:
    await auth.db.execute(
        update(ActivityRun)
        .where(ActivityRun.id == run_id)
        .values(updated_at=datetime.now(UTC) - timedelta(days=days))
    )
    await auth.db.commit()


async def _sweep(auth: AuthHarness, limit: int = service.IDLE_BATCH) -> int:
    cipher = auth.app.state.field_cipher
    ended = await service.end_idle(auth.db, cipher, datetime.now(UTC), limit=limit)
    await auth.db.commit()
    return ended


# --- C1: a sealed answer stays sealed --------------------------------------------------------


@pytest.mark.parametrize("kind", list(SINGLE_ANSWER))
async def test_ending_a_half_answered_game_keeps_the_answer_sealed(
    auth: AuthHarness, kind: str
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run, ended = await _ended_by_bob(alice, bob, pair.duo_id, kind)
        assert (ended["status"], ended["ended"]) == ("completed", True)
        assert (ended["mine"], ended["theirs"]) == (None, None)
        fetched = await run_of(bob, pair.duo_id, run["id"])
        listed = (await bob.get(runs_url(pair.duo_id))).json()["items"]
        own = await run_of(alice, pair.duo_id, run["id"])
    for shown in (fetched, *(item for item in listed if item["id"] == run["id"])):
        assert shown["theirs"] is None
        assert shown["partnerAnswered"] is True
    assert own["mine"] is not None
    assert own["theirs"] is None


async def test_the_live_end_keeps_the_answer_sealed(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run, _ = await _ended_by_bob(alice, bob, pair.duo_id, "our_questions")
        await deliver(auth)
        done = await bob_live.next("activity:completed")
    assert done["run"]["id"] == run["id"]
    assert (done["run"]["ended"], done["run"]["theirs"]) == (True, None)


async def test_two_weeks_quiet_keeps_the_answer_sealed(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "our_questions")
        await answered(alice, pair.duo_id, run["id"], "answer", text("The canteen at noon."))
        await _left_quiet(auth, run["id"])
        assert await _sweep(auth) == 1
        await deliver(auth)
        done = await bob_live.next("activity:completed")
        fetched = await run_of(bob, pair.duo_id, run["id"])
    assert (done["run"]["ended"], done["run"]["theirs"]) == (True, None)
    assert (fetched["status"], fetched["ended"], fetched["theirs"]) == ("completed", True, None)


# --- C1: a result you both made is kept ------------------------------------------------------


async def _both_answered(
    alice: httpx.AsyncClient, bob: httpx.AsyncClient, duo_id: str
) -> dict[str, Any]:
    run = await start(alice, duo_id, "our_questions")
    await answered(alice, duo_id, run["id"], "answer", text("Sunsets from the roof."))
    await answered(bob, duo_id, run["id"], "answer", text("The canteen at noon."))
    assert (await run_of(alice, duo_id, run["id"]))["status"] == "readyToReveal"
    return run


async def _moments_of(auth: AuthHarness, run_id: str) -> int:
    found = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run_id)
    )
    return int(found or 0)


async def test_end_game_on_a_ready_game_reveals_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await _both_answered(alice, bob, pair.duo_id)
        ended = await bob.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        theirs = await run_of(alice, pair.duo_id, run["id"])
    shown = ended.json()
    assert (shown["status"], shown["ended"]) == ("completed", False)
    assert shown["theirs"] == "Sunsets from the roof."
    assert theirs["theirs"] == "The canteen at noon."
    assert await _moments_of(auth, run["id"]) == 1


async def test_two_weeks_quiet_reveals_a_ready_game(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await _both_answered(alice, bob, pair.duo_id)
        await _left_quiet(auth, run["id"])
        assert await _sweep(auth) == 1
        shown = await run_of(bob, pair.duo_id, run["id"])
    assert (shown["status"], shown["ended"]) == ("completed", False)
    assert shown["theirs"] == "Sunsets from the roof."
    assert await _moments_of(auth, run["id"]) == 1


async def test_an_ended_hangout_cannot_be_our_plan(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run, _ = await _ended_by_bob(alice, bob, pair.duo_id, "first_hangout")
        saved = await alice.post(runs_url(pair.duo_id, run["id"], "save-plan"))
    assert saved.status_code == 409, saved.text
    assert saved.json()["code"] == "plan_ended"


# --- I1: a run says it was ended -------------------------------------------------------------


async def test_a_run_says_whether_it_was_ended(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        played = await start(alice, pair.duo_id, "would_you_rather")
        assert played["ended"] is False
        for question in played["questionIds"]:
            await answered(alice, pair.duo_id, played["id"], question, choice(0))
            await answered(bob, pair.duo_id, played["id"], question, choice(1))
        finished = await run_of(alice, pair.duo_id, played["id"])
        stopped = await start(alice, pair.duo_id, "book_cricket")
        ended = (await bob.post(runs_url(pair.duo_id, stopped["id"], "end"))).json()
    assert (finished["status"], finished["ended"]) == ("completed", False)
    assert (ended["status"], ended["ended"]) == ("completed", True)


# --- M1: an ended run wasn't played ----------------------------------------------------------


async def test_an_ended_game_leaves_its_questions_unplayed(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The same draw deals the same questions again: the ended run's are still unplayed."""
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        monkeypatch.setattr(service, "_RNG", random.Random(7))
        first = await start(alice, pair.duo_id, "this_or_that")
        await alice.post(runs_url(pair.duo_id, first["id"], "end"))
        monkeypatch.setattr(service, "_RNG", random.Random(7))
        again = await start(alice, pair.duo_id, "this_or_that")
    assert again["id"] != first["id"]
    assert again["questionIds"] == first["questionIds"]


async def test_an_ended_game_is_not_an_earlier_play_of_its_kind(auth: AuthHarness) -> None:
    """A choice game keeps a moment when it's the first of its kind, even with nothing
    matched (BR-45); one that was ended first doesn't take that away."""
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "this_or_that")
        await bob.post(runs_url(pair.duo_id, first["id"], "end"))
        run = await start(alice, pair.duo_id, "this_or_that")
        for question in run["questionIds"]:
            await answered(alice, pair.duo_id, run["id"], question, choice(0))
            await answered(bob, pair.duo_id, run["id"], question, choice(1))
        played = await run_of(alice, pair.duo_id, run["id"])
    assert (played["status"], played["ended"]) == ("completed", False)
    assert played["moment"] is not None


# --- M3: the sweep goes a batch at a time ----------------------------------------------------

QUIET = (
    ActivityKind.THIS_OR_THAT,
    ActivityKind.BOOK_CRICKET,
    ActivityKind.NEVER_HAVE_I_EVER,
    ActivityKind.WHO_MORE_LIKELY,
    ActivityKind.NAME_PLACE_ANIMAL_THING,
)


async def _quiet_runs(auth: AuthHarness, count: int) -> list[uuid.UUID]:
    """``count`` open runs, quiet for 15 days and more (the first the longest)."""
    pair = await matched_pair(auth)
    now = datetime.now(UTC)
    runs = [
        ActivityRun(
            match_id=uuid.UUID(pair.duo_id),
            kind=kind,
            started_by_id=pair.a.student.user_id,
            updated_at=now - timedelta(days=30 - n),
        )
        for n, kind in enumerate(QUIET[:count])
    ]
    auth.db.add_all(runs)
    await auth.db.flush()
    ids = [run.id for run in runs]
    await auth.db.commit()
    return ids


async def _still_open(auth: AuthHarness, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    auth.db.expire_all()
    found = await auth.db.scalars(
        select(ActivityRun.id).where(
            ActivityRun.id.in_(ids), ActivityRun.status != ActivityRunStatus.COMPLETED
        )
    )
    return set(found.all())


async def test_the_idle_sweep_ends_a_batch_at_a_time_longest_quiet_first(
    auth: AuthHarness,
) -> None:
    ids = await _quiet_runs(auth, 3)
    assert await _sweep(auth, limit=2) == 2
    assert await _still_open(auth, ids) == {ids[2]}
    assert await _sweep(auth, limit=2) == 1
    assert await _sweep(auth, limit=2) == 0
    assert await _still_open(auth, ids) == set()


async def test_the_idle_job_works_through_the_backlog(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "IDLE_BATCH", 2)
    ids = await _quiet_runs(auth, 5)
    assert await service.end_idle_job(auth.db, auth.app.state.field_cipher) == 5
    assert await _still_open(auth, ids) == set()
