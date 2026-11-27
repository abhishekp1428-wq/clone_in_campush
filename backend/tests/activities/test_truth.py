"""Truth or Dare (After dark): three turns each, alternating from the starter. A turn
picks truth or dare and the server draws the next card of that kind from the run's
own deck; a truth is answered in writing (or skipped), a dare is done or skipped.
Skips are never counted (spec, Truth or Dare)."""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

import pytest
from sqlalchemy import select

from app.db.enums import ActivityKind
from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, Match
from app.modules.activities.content import PRIVATE
from app.modules.activities.rules import truth
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

KIND = "truth_or_dare"
TRUTHS = {card.id: card.prompt for card in PRIVATE.truths}
DARES = {card.id: card.prompt for card in PRIVATE.dares}


def pick(choice: str) -> dict[str, Any]:
    return {"type": "tod_pick", "choice": choice}


def reply(outcome: str, text: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"type": "tod_reply", "outcome": outcome}
    if text is not None:
        body["text"] = text
    return body


async def _content(auth: AuthHarness, run_id: str) -> dict[str, Any]:
    run = await auth.db.get(ActivityRun, uuid.UUID(run_id), populate_existing=True)
    assert run is not None
    return dict(run.content)


def _invalid(response: Any, field: str, reason: str) -> None:
    assert response.status_code == 422, response.text
    body = response.json()
    assert body["code"] == "answer_invalid"
    assert body["fields"] == {field: reason}


async def test_turns_alternate_from_the_starter(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        assert run["kind"] == KIND
        assert (run["turn"], run["turnNumber"], run["turns"]) == ("me", 1, [])
        assert (await run_of(bob, pair.duo_id, run["id"]))["turn"] == "them"
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("truth"))
        await answered(alice, pair.duo_id, run["id"], "t1", reply("answered", "Your laugh."))
        theirs = await run_of(bob, pair.duo_id, run["id"])
    assert (theirs["turn"], theirs["turnNumber"]) == ("me", 2)
    assert theirs["turns"][0]["by"] == "them"
    assert theirs["status"] == "inProgress"


async def test_only_the_turns_player_picks_or_replies(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        refused = await send_answer(bob, pair.duo_id, run["id"], "t1-pick", pick("dare"))
        assert refused.status_code == 409
        assert refused.json()["code"] == "not_your_part"
        later = await send_answer(alice, pair.duo_id, run["id"], "t2-pick", pick("dare"))
        _invalid(later, "roundKey", "unknown")


async def test_a_pick_draws_the_next_unused_card_of_that_kind_and_keeps_it(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        deck = await _content(auth, run["id"])
        first = await send_answer(
            alice, pair.duo_id, run["id"], "t1-pick", pick("dare"), "cmd-pick-1"
        )
        assert first.status_code == 201
        assert first.json()["turns"][0]["card"] == DARES[deck["dares"][0]]
        again = await send_answer(
            alice, pair.duo_id, run["id"], "t1-pick", pick("dare"), "cmd-pick-1"
        )
        assert again.status_code == 200  # the same command: the same card
        assert again.json()["turns"][0]["card"] == DARES[deck["dares"][0]]
        other = await send_answer(
            alice, pair.duo_id, run["id"], "t1-pick", pick("truth"), "cmd-pick-1"
        )
        assert other.status_code == 422
        await answered(alice, pair.duo_id, run["id"], "t1", reply("done"))
        await answered(bob, pair.duo_id, run["id"], "t2-pick", pick("dare"))
        shown = await run_of(alice, pair.duo_id, run["id"])
    assert shown["turns"][1]["card"] == DARES[deck["dares"][1]]


async def test_a_card_is_not_shown_before_its_pick(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        deck = await _content(auth, run["id"])
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("truth"))
        for client in (alice, bob):
            shown = await run_of(client, pair.duo_id, run["id"])
            body = json.dumps(shown)
            assert "truths" not in shown
            assert "dares" not in shown
            drawn = TRUTHS[deck["truths"][0]]
            assert drawn in body
            for card in [*deck["truths"][1:], *deck["dares"]]:
                assert (TRUTHS | DARES)[card] not in body


async def test_a_truth_needs_3_to_200_characters_or_a_skip(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("truth"))
        rid = run["id"]
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("answered", "hi")),
            "text",
            "too_short",
        )
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("answered", "x" * 201)),
            "text",
            "too_long",
        )
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("answered")), "text", "too_short"
        )
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("skipped", "but")),
            "text",
            "invalid",
        )
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("done")), "outcome", "invalid"
        )
        done = await answered(alice, pair.duo_id, rid, "t1", reply("answered", "  The canteen.  "))
    assert done["turns"][0]["text"] == "The canteen."
    assert done["turns"][0]["outcome"] == "answered"


async def test_a_dare_is_done_or_skipped_and_carries_no_text(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("dare"))
        rid = run["id"]
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("answered", "Did it")),
            "outcome",
            "invalid",
        )
        _invalid(
            await send_answer(alice, pair.duo_id, rid, "t1", reply("done", "Did it")),
            "text",
            "invalid",
        )
        done = await answered(alice, pair.duo_id, rid, "t1", reply("skipped"))
    assert done["turns"][0] == {**done["turns"][0], "outcome": "skipped", "text": None}


async def test_a_reply_before_the_pick_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
        early = await send_answer(alice, pair.duo_id, run["id"], "t1", reply("skipped"))
    _invalid(early, "roundKey", "unknown")


async def _play_out(
    auth: AuthHarness, alice: Any, bob: Any, duo_id: str, run_id: str
) -> dict[str, Any]:
    last: dict[str, Any] = {}
    for n in range(1, 7):
        client = alice if n % 2 else bob
        choice = "truth" if n in (1, 4) else "dare"
        await answered(client, duo_id, run_id, f"t{n}-pick", pick(choice))
        outcome = (
            reply("answered", f"Answer number {n}.") if choice == "truth" else reply("skipped")
        )
        last = await answered(client, duo_id, run_id, f"t{n}", outcome)
    return last


async def test_six_turns_finish_the_run_and_keep_one_moment(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        done = await _play_out(auth, alice, bob, pair.duo_id, run["id"])
    assert done["status"] == "completed"
    assert done["turn"] is None
    assert len(done["turns"]) == 6
    moments = (
        await auth.db.scalars(select(DuoMoment).where(DuoMoment.run_id == uuid.UUID(run["id"])))
    ).all()
    assert len(moments) == 1


async def test_skips_count_for_nothing(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, KIND)
        done = await _play_out(auth, alice, bob, pair.duo_id, run["id"])
    stored = await auth.db.get(ActivityRun, uuid.UUID(run["id"]), populate_existing=True)
    assert stored is not None
    assert not stored.outcome  # no winner, no tally
    assert "skip" not in json.dumps({key: value for key, value in done.items() if key != "turns"})


def test_unplayed_cards_come_first_across_runs() -> None:
    match = Match(id=uuid.uuid4(), user_low_id=uuid.uuid4(), user_high_id=uuid.uuid4())
    viewer = match.user_low_id
    first = truth.new_content(match, viewer, [], rand=lambda n: 0)
    second = truth.new_content(match, viewer, [first], rand=lambda n: 0)
    assert len(first["truths"]) == len(first["dares"]) == truth.TURNS
    assert not set(first["truths"]) & set(second["truths"])
    assert not set(first["dares"]) & set(second["dares"])
    assert first["order"] == [str(viewer), str(match.user_high_id)]


async def test_the_truths_text_is_encrypted_at_rest_and_never_logged(
    auth: AuthHarness, caplog: pytest.LogCaptureFixture
) -> None:
    secret = "Moonlit-ferris-77c2 rooftop"
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    caplog.set_level(logging.DEBUG)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("truth"))
        await answered(alice, pair.duo_id, run["id"], "t1", reply("answered", secret))
    rows = (
        await auth.db.scalars(
            select(ActivityAnswer.payload).where(ActivityAnswer.round_key == "t1")
        )
    ).all()
    assert rows
    assert all(secret.encode() not in bytes(row) for row in rows)
    assert secret not in caplog.text


def test_truth_or_dare_is_an_after_dark_kind() -> None:
    from app.modules.duos.after_dark import AFTER_DARK_KINDS

    assert ActivityKind.TRUTH_OR_DARE in AFTER_DARK_KINDS


async def test_a_retried_reply_with_other_words_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, KIND)
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick("truth"))
        first = await send_answer(
            alice, pair.duo_id, run["id"], "t1", reply("answered", "The canteen."), "cmd-reply-1"
        )
        assert first.status_code == 201
        same = await send_answer(
            alice, pair.duo_id, run["id"], "t1", reply("answered", "The canteen."), "cmd-reply-1"
        )
        assert same.status_code == 200
        other = await send_answer(
            alice, pair.duo_id, run["id"], "t1", reply("answered", "The library."), "cmd-reply-1"
        )
    assert other.status_code == 422
