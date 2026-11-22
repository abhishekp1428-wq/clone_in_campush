"""Name Place Animal Thing: three lettered rounds, each opened, then answered in a minute."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select

from app.db.models import ActivityRun
from app.modules.activities import service
from app.modules.activities.rules import npat
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

OPEN = {"type": "open"}


def names(name: str = "", place: str = "", animal: str = "", thing: str = "") -> dict[str, Any]:
    return {"type": "names", "name": name, "place": place, "animal": animal, "thing": thing}


async def _letters(auth: AuthHarness, run_id: str) -> list[str]:
    await auth.db.rollback()
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run_id))).one()
    return list(row.content["letters"])


def test_name_scoring_unique_same_wrong_blank() -> None:
    mine = {"name": "Maya", "place": "Madrid", "animal": "Mouse", "thing": ""}
    theirs = {"name": "maya ", "place": "Paris", "animal": "Moose", "thing": "Mug"}
    assert npat.score_round("M", mine, theirs) == (
        {"name": 5, "place": 10, "animal": 10, "thing": 0},
        {"name": 5, "place": 0, "animal": 10, "thing": 10},
    )
    accents = npat.score_round("E", {"name": "Élan", "place": "ÉCOLE"}, {"name": "elan"})
    assert accents[0]["name"] == 5
    assert accents[0]["place"] == 10
    wrong = npat.score_round("M", {"name": "Zed"}, {"name": "zed"})
    assert wrong[0]["name"] == wrong[1]["name"] == 0
    assert accents[1] == {"name": 5, "place": 0, "animal": 0, "thing": 0}


async def test_name_letter_hidden_until_opened(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        letters = await _letters(auth, run["id"])
        assert len(set(letters)) == 3
        assert run["openRound"] is None
        assert run["openLetter"] is None
        assert run["openedAt"] is None
        await answered(alice, pair.duo_id, run["id"], "r1-open", OPEN)
        mine = await run_of(alice, pair.duo_id, run["id"])
        theirs = await run_of(bob, pair.duo_id, run["id"])
    assert mine["openRound"] == 1
    assert mine["openLetter"] == letters[0]
    assert mine["openedAt"] is not None
    assert theirs["openRound"] is None
    assert theirs["openLetter"] is None
    assert theirs["rounds"] == []
    for later in letters[1:]:
        assert f'"{later}"' not in str(mine).replace("'", '"')


async def test_name_must_answer_round_before_opening_next(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        padded = await send_answer(alice, pair.duo_id, run["id"], "r01-open", OPEN)
        skipped = await send_answer(alice, pair.duo_id, run["id"], "r2-open", OPEN)
        unopened = await send_answer(alice, pair.duo_id, run["id"], "r1", names("x"))
        await answered(alice, pair.duo_id, run["id"], "r1-open", OPEN)
        early = await send_answer(alice, pair.duo_id, run["id"], "r2-open", OPEN)
        await answered(alice, pair.duo_id, run["id"], "r1", names("x"))
        later = await send_answer(alice, pair.duo_id, run["id"], "r2-open", OPEN)
    assert skipped.status_code == 422
    assert padded.status_code == 422
    assert padded.json()["code"] == "answer_invalid"
    assert padded.json()["fields"] == {"roundKey": "unknown"}
    assert unopened.status_code == 422
    assert unopened.json()["fields"] == {"roundKey": "not_open"}
    assert early.status_code == 422
    assert early.json()["fields"] == {"roundKey": "order"}
    assert later.status_code == 201


async def test_name_late_answer_stored_as_blanks(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = {"at": datetime.now(UTC)}
    monkeypatch.setattr(service, "_now", lambda: clock["at"])
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        letter = (await _letters(auth, run["id"]))[0]
        for who in (alice, bob):
            await answered(who, pair.duo_id, run["id"], "r1-open", OPEN)
        clock["at"] += timedelta(seconds=60 + 30 - 1)
        on_time = await answered(
            bob, pair.duo_id, run["id"], "r1", names(f"{letter}ob", f"{letter}ome")
        )
        assert on_time["sealed"] == [1]
        clock["at"] += timedelta(seconds=2)
        late = await answered(alice, pair.duo_id, run["id"], "r1", names(f"{letter}an"))
    assert late["rounds"][0]["fields"]["name"] == {
        "mine": "",
        "theirs": f"{letter}ob",
        "mineScore": 0,
        "theirsScore": 10,
    }
    assert late["totals"] == {"mine": 0, "theirs": 20}


async def test_name_completes_after_three_rounds_with_outcome(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        letters = await _letters(auth, run["id"])
        for n, letter in enumerate(letters, start=1):
            await answered(alice, pair.duo_id, run["id"], f"r{n}-open", OPEN)
            await answered(bob, pair.duo_id, run["id"], f"r{n}-open", OPEN)
            after_open = await run_of(alice, pair.duo_id, run["id"])
            assert len(after_open["rounds"]) == n - 1
            await answered(
                alice,
                pair.duo_id,
                run["id"],
                f"r{n}",
                names(f"{letter}a", f"{letter}b", f"{letter}c", f"{letter}d"),
            )
            waiting = await run_of(alice, pair.duo_id, run["id"])
            if n < 3:
                assert waiting["sealed"] == [n]
            final = await answered(
                bob, pair.duo_id, run["id"], f"r{n}", names(f"{letter}a", f"{letter}x")
            )
        mine = await run_of(alice, pair.duo_id, run["id"])
    # per round: name same (5 each), place differs (10 each), alice also animal and thing (20)
    assert final["status"] == "completed"
    assert mine["totals"] == {"mine": 105, "theirs": 45}
    assert mine["winner"] == "me"
    assert [r["letter"] for r in mine["rounds"]] == letters
    await auth.db.rollback()
    row = (await auth.db.scalars(select(ActivityRun).where(ActivityRun.id == run["id"]))).one()
    assert row.outcome == {
        "winner": str(pair.a.student.user_id),
        "score": {str(pair.a.student.user_id): 105, str(pair.b.student.user_id): 45},
    }


async def test_name_late_retry_with_other_words_refused(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = {"at": datetime.now(UTC)}
    monkeypatch.setattr(service, "_now", lambda: clock["at"])
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        await answered(alice, pair.duo_id, run["id"], "r1-open", OPEN)
        clock["at"] += timedelta(seconds=200)
        first = await send_answer(
            alice, pair.duo_id, run["id"], "r1", names("Ann"), command_id="late-command-1"
        )
        same = await send_answer(
            alice, pair.duo_id, run["id"], "r1", names("Ann"), command_id="late-command-1"
        )
        other = await send_answer(
            alice, pair.duo_id, run["id"], "r1", names("Bob"), command_id="late-command-1"
        )
    assert first.status_code == 201
    assert same.status_code == 200
    assert other.status_code == 422
    assert other.json()["code"] == "client_command_id_reused"
