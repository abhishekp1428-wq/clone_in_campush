"""This or That as one hand: the deal, nothing of theirs until both have answered every
card, the flag, and the runs from before that still reveal a question at a time."""

from __future__ import annotations

import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import update

from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT, ChoiceCard
from app.modules.activities.rules.this_or_that import deal
from tests.activities.conftest import answered, choice, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed

# --- the deal ----------------------------------------------------------------------------------

THEMES = ("food", "campus", "weekend", "screen", "music", "travel", "habits", "social", "whatif")


def card(card_id: str, theme: str, *, tiebreak: bool = False) -> ChoiceCard:
    return ChoiceCard(id=card_id, theme=theme, tiebreak=tiebreak)


def test_a_hand_is_nine_themes_in_order_then_the_first_tiebreaker() -> None:
    cards = [card(f"{theme}-{n}", theme) for n in range(3) for theme in THEMES]
    cards += [card("tie-1", "food", tiebreak=True), card("tie-2", "music", tiebreak=True)]
    order = [c.id for c in reversed(cards)]
    assert deal(order, cards) == [*(f"{theme}-2" for theme in reversed(THEMES)), "tie-2"]


def test_short_of_nine_themes_the_hand_takes_the_next_cards() -> None:
    cards = [card(f"{theme}-{n}", theme) for theme in ("food", "music") for n in range(6)]
    cards.append(card("tie", "campus", tiebreak=True))
    hand = deal([c.id for c in cards], cards)
    assert hand == [
        "food-0",
        "music-0",
        *(f"food-{n}" for n in range(1, 6)),
        "music-1",
        "music-2",
        "tie",
    ]


def test_with_no_tiebreak_card_the_last_is_the_next_card_not_dealt() -> None:
    cards = [card(f"{theme}-{n}", theme) for n in range(2) for theme in THEMES]
    hand = deal([c.id for c in cards], cards)
    assert hand == [*(f"{theme}-0" for theme in THEMES), "food-1"]


def test_a_small_pool_deals_what_there_is_and_skips_ids_it_does_not_know() -> None:
    cards = [card("a", "food"), card("b", "food")]
    assert deal(["gone", "b", "a"], cards) == ["b", "a"]
    assert deal([], cards) == []


# --- the hand ----------------------------------------------------------------------------------


def flagged(value: int) -> dict[str, Any]:
    return {**choice(value), "flag": True}


async def test_nothing_of_theirs_shows_until_both_have_answered_every_card(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, duo, "this_or_that")
        keys = run["questionIds"]
        assert (run["hand"], len(keys), run["partnerProgress"]) == (True, 10, 0)
        cards = {c.id: c for c in CONTENT.choice_cards[ActivityKind.THIS_OR_THAT]}
        assert len({cards[key].theme for key in keys[:-1]}) == 9
        assert cards[keys[-1]].tiebreak
        await answered(bob, duo, run["id"], keys[0], choice(1))
        mine = await answered(alice, duo, run["id"], keys[0], choice(1))
        # Both have picked the first card, and it still isn't shown.
        assert mine["rounds"] == []
        assert mine["sealed"] == [{"questionId": keys[0], "mine": 1, "flag": False}]
        assert (mine["partnerAnswered"], mine["partnerProgress"]) == ([], 1)
        assert mine["status"] == "inProgress"
        for key in keys[1:]:
            await answered(bob, duo, run["id"], key, choice(0))
        waiting = await run_of(bob, duo, run["id"])
        assert waiting["status"] == "waitingForPartner"
        assert (waiting["rounds"], waiting["partnerProgress"]) == ([], 1)
        for key in keys[1:-1]:
            await answered(alice, duo, run["id"], key, choice(0))
        nearly = await run_of(alice, duo, run["id"])
        assert (nearly["rounds"], nearly["partnerProgress"], nearly["status"]) == (
            [],
            10,
            "inProgress",
        )
        assert (await run_of(bob, duo, run["id"]))["rounds"] == []
        done = await answered(alice, duo, run["id"], keys[-1], choice(1))
        assert done["status"] == "completed"
        assert [r["questionId"] for r in done["rounds"]] == keys
        assert done["rounds"][0] == {
            "questionId": keys[0],
            "mine": 1,
            "theirs": 1,
            "mineFlag": False,
            "theirsFlag": False,
        }
        assert done["sealed"] == []
        assert done["moment"]["kind"] == "this_or_that"
        assert len((await run_of(bob, duo, run["id"]))["rounds"]) == 10


async def test_live_a_hand_says_they_answered_never_which_and_reveals_once(
    auth: AuthHarness,
) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, duo, "this_or_that")
        for key in run["questionIds"]:
            await answered(alice, duo, run["id"], key, choice(0))
            await answered(bob, duo, run["id"], key, choice(1))
        await deliver(auth)
        heard: dict[str, list[dict[str, Any]]] = defaultdict(list)
        # A run's last answer and its end commit together, so they come in either order.
        while len(heard["activity:answered"]) < 20 or not heard["activity:completed"]:
            event = await bob_live.next()
            heard[event["type"]].append(event)
        await bob_live.silent("activity:answered", "activity:completed", "activity:revealed")
    assert {event["roundKey"] for event in heard["activity:answered"]} == {None}
    assert "activity:revealed" not in heard
    (done,) = heard["activity:completed"]
    assert len(done["run"]["rounds"]) == 10


async def test_a_flag_goes_on_one_pick_and_shows_with_the_reveal(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, duo, "this_or_that")
        first, second, *rest = run["questionIds"]
        sent = await send_answer(alice, duo, run["id"], first, flagged(1), "command-flag-1")
        assert sent.status_code == 201
        assert sent.json()["sealed"] == [{"questionId": first, "mine": 1, "flag": True}]
        retry = await send_answer(alice, duo, run["id"], first, flagged(1), "command-flag-1")
        assert retry.status_code == 200
        again = await send_answer(alice, duo, run["id"], second, flagged(0))
        assert again.status_code == 409
        assert again.json()["code"] == "flag_used"
        for bad in ("yes", 1, None):
            wrong = await send_answer(alice, duo, run["id"], second, {**choice(0), "flag": bad})
            assert wrong.status_code == 422, bad
        seen_by_bob = await run_of(bob, duo, run["id"])
        assert (seen_by_bob["rounds"], seen_by_bob["sealed"]) == ([], [])
        # Each member has a flag of their own.
        await answered(bob, duo, run["id"], first, flagged(0))
        for key in (second, *rest):
            await answered(alice, duo, run["id"], key, choice(0))
            await answered(bob, duo, run["id"], key, choice(0))
        done = await run_of(alice, duo, run["id"])
    assert done["rounds"][0] == {
        "questionId": first,
        "mine": 1,
        "theirs": 0,
        "mineFlag": True,
        "theirsFlag": True,
    }
    assert not any(r["mineFlag"] or r["theirsFlag"] for r in done["rounds"][1:])


async def _before_the_hand(auth: AuthHarness, run_id: str) -> None:
    """Makes a run look like one started before This or That became a hand."""
    run = await auth.db.get(ActivityRun, uuid.UUID(run_id))
    assert run is not None
    questions = run.content["questions"]
    await auth.db.execute(
        update(ActivityRun).where(ActivityRun.id == run_id).values(content={"questions": questions})
    )
    await auth.db.commit()


async def test_a_flag_anywhere_but_a_hand_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with client_of(auth, pair.a) as alice:
        older = await start(alice, duo, "this_or_that")
        await _before_the_hand(auth, older["id"])
        other = await start(alice, duo, "would_you_rather")
        for run in (older, other):
            refused = await send_answer(alice, duo, run["id"], run["questionIds"][0], flagged(0))
            assert refused.status_code == 422
            assert refused.json()["code"] == "flag_not_allowed"
            assert refused.json()["fields"] == {"flag": "not_allowed"}


async def test_a_run_from_before_the_hand_still_reveals_a_question_at_a_time(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, duo, "this_or_that")
        await _before_the_hand(auth, run["id"])
        first = run["questionIds"][0]
        await answered(alice, duo, run["id"], first, choice(1))
        seen_by_bob = await run_of(bob, duo, run["id"])
        assert seen_by_bob["hand"] is False
        assert (seen_by_bob["partnerAnswered"], seen_by_bob["partnerProgress"]) == ([first], 1)
        theirs = await answered(bob, duo, run["id"], first, choice(0))
        assert theirs["rounds"] == [
            {"questionId": first, "mine": 0, "theirs": 1, "mineFlag": False, "theirsFlag": False}
        ]
        await answered(alice, duo, run["id"], run["questionIds"][1], choice(1))
        assert (await run_of(alice, duo, run["id"]))["status"] == "waitingForPartner"
