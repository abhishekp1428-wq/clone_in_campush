"""What a student types in a game reaches the other member as words, so a Free
student's answer is held to the Free plan's shape the way a Free message is (spec
5.10). Which words count is chat's rule, tested in ``tests/chat/test_free_message_limits``;
here: every game with words in it asks, and a paid plan's words are not read."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.modules.activities import service
from app.modules.activities.content import CONTENT
from tests.activities.conftest import answered, send_answer, sketch, start, text, word_guess
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

WRITTEN = ("our_questions", "campus_memory")
NUMBER = "call me on 9876543210"


def _refused(response: httpx.Response, title: str) -> None:
    assert response.status_code == 422, response.text
    body = response.json()
    assert body["code"] == "contact_details_refused"
    # Worded for a game, not for a chat's first message.
    assert (body["title"], body["detail"]) == (title, "Take that out and try again.")


def _names(**fields: str) -> dict[str, Any]:
    return {"type": "names", "name": "", "place": "", "animal": "", "thing": "", **fields}


@pytest.mark.parametrize("kind", WRITTEN)
async def test_a_free_students_number_is_refused_and_not_sealed(
    auth: AuthHarness, kind: str
) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
        refused = await send_answer(alice, pair.duo_id, run["id"], "answer", text(NUMBER))
        _refused(refused, "Phone numbers can't go in a free answer.")
        # The answer is still theirs to write.
        await answered(alice, pair.duo_id, run["id"], "answer", text("Chai, in room 204."))


@pytest.mark.parametrize("kind", WRITTEN)
async def test_a_paid_plans_answer_is_not_read(auth: AuthHarness, kind: str) -> None:
    pair = await matched_pair(auth)  # Crush+, the harness default
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
        await answered(alice, pair.duo_id, run["id"], "answer", text(NUMBER))


async def test_a_truth_is_held_to_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "truth_or_dare")
        pick = {"type": "tod_pick", "choice": "truth"}
        await answered(alice, pair.duo_id, run["id"], "t1-pick", pick)
        reply = {"type": "tod_reply", "outcome": "answered", "text": "find me, @rahul_99"}
        refused = await send_answer(alice, pair.duo_id, run["id"], "t1", reply)
    _refused(refused, "Usernames can't go in a free answer.")


async def test_a_guess_is_held_to_it_and_not_used_up(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        strokes = sketch([[[0, 0, 0], [500, 500, 400]]])
        await answered(alice, pair.duo_id, run["id"], "sketch", strokes)
        refused = await send_answer(bob, pair.duo_id, run["id"], "g1", word_guess("9876543210"))
        _refused(refused, "Phone numbers can't go in a free answer.")
        await answered(bob, pair.duo_id, run["id"], "g1", word_guess("kite"))


async def test_a_name_sheet_is_held_to_it_but_an_app_is_a_fair_thing(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        await answered(alice, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        # Split over two fields, it's still the one number the other member reads.
        split = _names(name="98765", place="43210", thing="Instagram")
        refused = await send_answer(alice, pair.duo_id, run["id"], "r1", split)
        _refused(refused, "Phone numbers can't go in a free answer.")
        link = _names(thing="Instagram.com")
        _refused(
            await send_answer(alice, pair.duo_id, run["id"], "r1", link),
            "Links can't go in a free answer.",
        )
        await answered(alice, pair.duo_id, run["id"], "r1", _names(thing="Instagram"))


async def test_a_late_name_sheet_still_goes_in_as_blanks(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Nobody reads what a late sheet said, so it isn't refused: refusing it would leave
    the round waiting for good."""
    at = datetime.now(UTC)
    monkeypatch.setattr(service, "_now", lambda: at)
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        await answered(alice, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        at += timedelta(seconds=CONTENT.name_seconds + CONTENT.name_grace + 1)
        late = await answered(alice, pair.duo_id, run["id"], "r1", _names(name="9876543210"))
    assert late["sealed"] == [1]


# --- a number split over a game's answers is still one number ----------------------------------


async def test_a_number_split_over_a_sheets_fields_or_rounds_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "name_place_animal_thing")
        await answered(alice, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        # A letter between the halves doesn't make them two numbers.
        apart = _names(name="98765", place="M", animal="43210")
        _refused(
            await send_answer(alice, pair.duo_id, run["id"], "r1", apart),
            "Phone numbers can't go in a free answer.",
        )
        await answered(alice, pair.duo_id, run["id"], "r1", _names(name="98765"))
        await answered(alice, pair.duo_id, run["id"], "r2-open", {"type": "open"})
        _refused(
            await send_answer(alice, pair.duo_id, run["id"], "r2", _names(name="43210")),
            "Phone numbers can't go in a free answer.",
        )


async def test_a_number_split_over_guesses_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        strokes = sketch([[[0, 0, 0], [500, 500, 400]]])
        await answered(alice, pair.duo_id, run["id"], "sketch", strokes)
        await answered(bob, pair.duo_id, run["id"], "g1", word_guess("98765"))
        _refused(
            await send_answer(bob, pair.duo_id, run["id"], "g2", word_guess("43210")),
            "Phone numbers can't go in a free answer.",
        )


async def test_a_number_split_over_truths_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "truth_or_dare")
        truth = {"type": "tod_pick", "choice": "truth"}

        def reply(words: str) -> dict[str, Any]:
            return {"type": "tod_reply", "outcome": "answered", "text": words}

        await answered(alice, pair.duo_id, run["id"], "t1-pick", truth)
        await answered(alice, pair.duo_id, run["id"], "t1", reply("ask me, 98765"))
        # The other member's words are theirs, never joined to these.
        await answered(bob, pair.duo_id, run["id"], "t2-pick", truth)
        await answered(bob, pair.duo_id, run["id"], "t2", reply("43210 times, honestly"))
        await answered(alice, pair.duo_id, run["id"], "t3-pick", truth)
        _refused(
            await send_answer(alice, pair.duo_id, run["id"], "t3", reply("then 43210")),
            "Phone numbers can't go in a free answer.",
        )
