"""Duo activities between two real students: runs, sealed answers, reveals, moments."""

from __future__ import annotations

import asyncio
from typing import Any

from sqlalchemy import func, select

from app.db.models import ActivityAnswer, DuoMoment, OutboxEvent
from tests.activities.conftest import (
    answered,
    choice,
    guess,
    reveal,
    run_of,
    runs_url,
    send_answer,
    start,
    text,
)
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.discovery.conftest import act_as
from tests.duos.conftest import get_duo, matched_pair, new_member

# --- runs --------------------------------------------------------------------------------------


async def test_one_open_run_per_kind_and_starting_again_resumes_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await alice.post(runs_url(pair.duo_id), json={"kind": "this_or_that"})
        assert first.status_code == 201, first.text
        run = first.json()
        assert run["kind"] == "this_or_that"
        assert run["startedBy"] == "me"
        assert run["status"] == "inProgress"
        assert len(run["questionIds"]) == 5
        again = await bob.post(runs_url(pair.duo_id), json={"kind": "this_or_that"})
        assert again.status_code == 200
        assert again.json()["id"] == run["id"]
        assert again.json()["startedBy"] == "them"
        assert again.json()["questionIds"] == run["questionIds"]
        other = await start(bob, pair.duo_id, "would_you_rather")
        assert other["id"] != run["id"]
        listed = (await alice.get(runs_url(pair.duo_id))).json()["items"]
        assert {item["id"] for item in listed} == {run["id"], other["id"]}
        only = (await alice.get(runs_url(pair.duo_id), params={"kind": "would_you_rather"})).json()
        assert [item["id"] for item in only["items"]] == [other["id"]]


async def test_both_starting_at_once_get_the_same_run(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        runs = await asyncio.gather(
            start(alice, pair.duo_id, "our_questions"), start(bob, pair.duo_id, "our_questions")
        )
    assert runs[0]["id"] == runs[1]["id"]


async def test_the_next_run_asks_questions_not_played_yet(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "our_questions")
        await answered(alice, pair.duo_id, run["id"], "answer", text("Chai after class."))
        await answered(bob, pair.duo_id, run["id"], "answer", text("A long walk."))
        assert (await reveal(alice, pair.duo_id, run["id"])).status_code == 200
        following = await start(bob, pair.duo_id, "our_questions")
        assert following["id"] != run["id"]
        assert following["questionId"] != run["questionId"]


# --- choice games ------------------------------------------------------------------------------


async def test_choice_rounds_reveal_only_when_both_have_picked(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "this_or_that")
        first, *rest = run["questionIds"]
        mine = await answered(alice, pair.duo_id, run["id"], first, choice(1))
        assert mine["sealed"] == [{"questionId": first, "mine": 1}]
        assert mine["rounds"] == []
        seen_by_bob = await run_of(bob, pair.duo_id, run["id"])
        assert seen_by_bob["partnerAnswered"] == [first]
        assert seen_by_bob["sealed"] == []
        assert seen_by_bob["rounds"] == []
        theirs = await answered(bob, pair.duo_id, run["id"], first, choice(1))
        assert theirs["rounds"] == [{"questionId": first, "mine": 1, "theirs": 1}]
        assert (await run_of(alice, pair.duo_id, run["id"]))["rounds"] == [
            {"questionId": first, "mine": 1, "theirs": 1}
        ]
        for question in rest:
            await answered(alice, pair.duo_id, run["id"], question, choice(0))
            assert (await run_of(alice, pair.duo_id, run["id"]))["status"] == "waitingForPartner"
            await answered(bob, pair.duo_id, run["id"], question, choice(1))
        done = await run_of(alice, pair.duo_id, run["id"])
        assert done["status"] == "completed"
        assert len(done["rounds"]) == 5
        assert done["moment"]["kind"] == "this_or_that"


async def test_a_choice_game_with_nothing_in_common_keeps_a_moment_only_the_first_time(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        moments = []
        for _ in range(2):
            run = await start(alice, pair.duo_id, "would_you_rather")
            for question in run["questionIds"]:
                await answered(alice, pair.duo_id, run["id"], question, choice(0))
                last = await answered(bob, pair.duo_id, run["id"], question, choice(1))
            moments.append(last["moment"])
    assert moments[0] is not None
    assert moments[1] is None


async def test_a_retry_returns_the_run_and_never_answers_twice(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "this_or_that")
        first, second, *_ = run["questionIds"]
        sent = await send_answer(alice, pair.duo_id, run["id"], first, choice(0), "command-0001")
        assert sent.status_code == 201
        retry = await send_answer(alice, pair.duo_id, run["id"], first, choice(0), "command-0001")
        assert retry.status_code == 200
        assert retry.json()["sealed"] == sent.json()["sealed"]
        twice = await send_answer(alice, pair.duo_id, run["id"], first, choice(1))
        assert twice.status_code == 409
        assert twice.json()["code"] == "already_answered"
        reused = await send_answer(alice, pair.duo_id, run["id"], second, choice(0), "command-0001")
        assert reused.status_code == 422
        assert reused.json()["code"] == "client_command_id_reused"
    stored = await auth.db.scalar(
        select(func.count()).select_from(ActivityAnswer).where(ActivityAnswer.run_id == run["id"])
    )
    assert stored == 1


async def test_simultaneous_final_answers_complete_exactly_once(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "would_you_rather")
        *early, last = run["questionIds"]
        for question in early:
            await answered(alice, pair.duo_id, run["id"], question, choice(1))
            await answered(bob, pair.duo_id, run["id"], question, choice(1))
        results = await asyncio.gather(
            answered(alice, pair.duo_id, run["id"], last, choice(0)),
            answered(bob, pair.duo_id, run["id"], last, choice(0)),
        )
        # One of the two went second and completed it; the first was still waiting.
        assert sorted(result["status"] for result in results) == ["completed", "waitingForPartner"]
        finals = [await run_of(client, pair.duo_id, run["id"]) for client in (alice, bob)]
    assert {final["status"] for final in finals} == {"completed"}
    assert finals[0]["moment"]["id"] == finals[1]["moment"]["id"]
    assert await _count_changes(auth, run["id"], "completed") == 1
    assert await _moments(auth, run["id"]) == 1


async def test_simultaneous_answers_and_reveals_happen_once(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "campus_memory")
        await asyncio.gather(
            answered(alice, pair.duo_id, run["id"], "answer", text("The fest, obviously.")),
            answered(bob, pair.duo_id, run["id"], "answer", text("Getting lost in week one.")),
        )
        assert await _count_changes(auth, run["id"], "ready") == 1
        revealed = await asyncio.gather(
            reveal(alice, pair.duo_id, run["id"]), reveal(bob, pair.duo_id, run["id"])
        )
    assert [response.status_code for response in revealed] == [200, 200]
    assert await _count_changes(auth, run["id"], "revealed") == 1
    assert await _moments(auth, run["id"]) == 1


# --- written answers ---------------------------------------------------------------------------


async def test_written_answers_are_sealed_until_revealed(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "our_questions")
        mine = await answered(alice, pair.duo_id, run["id"], "answer", text("Rain on the roof."))
        assert mine["status"] == "waitingForPartner"
        assert mine["mine"] == "Rain on the roof."
        seen_by_bob = await run_of(bob, pair.duo_id, run["id"])
        assert seen_by_bob == {
            **seen_by_bob,
            "status": "inProgress",
            "mine": None,
            "theirs": None,
            "partnerAnswered": True,
        }
        early = await reveal(alice, pair.duo_id, run["id"])
        assert early.status_code == 425
        assert early.json()["code"] == "not_ready"
        ready = await answered(bob, pair.duo_id, run["id"], "answer", text("Mango season."))
        assert ready["status"] == "readyToReveal"
        assert ready["theirs"] is None
        assert (await run_of(alice, pair.duo_id, run["id"]))["theirs"] is None
        shown = await reveal(alice, pair.duo_id, run["id"])
        assert shown.status_code == 200
        assert shown.json()["status"] == "completed"
        assert shown.json()["theirs"] == "Mango season."
        assert shown.json()["moment"]["kind"] == "our_questions"
        assert (await run_of(bob, pair.duo_id, run["id"]))["theirs"] == "Rain on the roof."
        again = await reveal(bob, pair.duo_id, run["id"])
        assert again.status_code == 200
        assert again.json()["moment"] == shown.json()["moment"]
        late = await send_answer(bob, pair.duo_id, run["id"], "answer", text("Changed my mind."))
        assert late.status_code == 409
        assert late.json()["code"] == "run_closed"


async def test_written_answers_are_checked_and_encrypted(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "our_questions")
        for bad, reason in (("hi", "too_short"), ("x" * 201, "too_long"), ("a\u0007bc", "invalid")):
            response = await send_answer(alice, pair.duo_id, run["id"], "answer", text(bad))
            assert response.status_code == 422, bad
            assert response.json()["fields"] == {"text": reason}
        wrong_kind = await send_answer(alice, pair.duo_id, run["id"], "answer", choice(0))
        assert wrong_kind.status_code == 422
        unknown = await send_answer(alice, pair.duo_id, run["id"], "picks", text("Hello there"))
        assert unknown.json()["fields"] == {"roundKey": "unknown"}
        await answered(alice, pair.duo_id, run["id"], "answer", text("  The terrace at dusk.  "))
    stored = await auth.db.scalar(select(ActivityAnswer.payload))
    assert stored is not None
    assert b"terrace" not in stored


# --- two truths --------------------------------------------------------------------------------

STATEMENTS = ["I've met a movie star.", "I can juggle.", "I've never seen snow."]


async def test_the_real_partner_writes_the_two_truths(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "two_truths")
        assert run["author"] == "me"
        assert run["statements"] is None
        waiting = await run_of(bob, pair.duo_id, run["id"])
        assert (waiting["author"], waiting["status"]) == ("them", "waitingForPartner")
        too_early = await send_answer(bob, pair.duo_id, run["id"], "guess", guess(0))
        assert too_early.status_code == 425
        not_hers = await send_answer(alice, pair.duo_id, run["id"], "guess", guess(0))
        assert (not_hers.status_code, not_hers.json()["code"]) == (409, "not_your_part")
        written = await answered(
            alice,
            pair.duo_id,
            run["id"],
            "statements",
            {"type": "statements", "statements": STATEMENTS, "lieIndex": 2},
        )
        assert (written["lieIndex"], written["status"]) == (2, "waitingForPartner")
        to_guess = await run_of(bob, pair.duo_id, run["id"])
        assert to_guess["statements"] == STATEMENTS
        assert to_guess["lieIndex"] is None
        assert to_guess["status"] == "inProgress"
        not_his = await send_answer(
            bob,
            pair.duo_id,
            run["id"],
            "statements",
            {"type": "statements", "statements": STATEMENTS, "lieIndex": 0},
        )
        assert not_his.json()["code"] == "not_your_part"
        guessed = await answered(bob, pair.duo_id, run["id"], "guess", guess(1))
        assert guessed == {**guessed, "status": "completed", "guess": 1, "lieIndex": 2}
        assert guessed["moment"]["kind"] == "two_truths"
        told = await run_of(alice, pair.duo_id, run["id"])
        assert (told["guess"], told["status"]) == (1, "completed")


async def test_two_truths_statements_are_checked(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "two_truths")
        for statements, lie, field in (
            (STATEMENTS[:2], 0, "statements"),
            ([STATEMENTS[0], STATEMENTS[0].upper(), STATEMENTS[2]], 0, "statements"),
            ([*STATEMENTS[:2], "no"], 0, "statements"),
            (STATEMENTS, 3, "lieIndex"),
        ):
            response = await send_answer(
                alice,
                pair.duo_id,
                run["id"],
                "statements",
                {"type": "statements", "statements": statements, "lieIndex": lie},
            )
            assert response.status_code == 422, statements
            assert field in response.json()["fields"]


# --- guess me ----------------------------------------------------------------------------------


async def test_guess_me_asks_about_the_partners_real_answers(auth: AuthHarness) -> None:
    alice_member = await new_member(auth)
    bob_member = await new_member(auth)
    pair = await matched_pair(auth)
    del alice_member, bob_member
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "guess_me")
        assert len(run["questionIds"]) == 3
        assert "answer" not in str(run["prompts"])
        prompt = run["prompts"][0]
        assert len(prompt["options"]) == 4
        bad = await send_answer(alice, pair.duo_id, run["id"], prompt["questionId"], guess(7))
        assert bad.status_code == 422
        after = await answered(alice, pair.duo_id, run["id"], prompt["questionId"], guess(0))
        [round_] = after["rounds"]
        truth = round_["options"][round_["answer"]]
        # Bob's own profile answers (the defaults every test student has).
        assert truth in {
            "Campus walk",
            "Library regular",
            "Calm",
            "Music",
            "Slow burn",
        }
        seen_by_bob = await run_of(bob, pair.duo_id, run["id"])
        assert seen_by_bob["partnerAnswered"] == [prompt["questionId"]]
        assert seen_by_bob["rounds"] == []
        for other in run["questionIds"][1:]:
            await answered(alice, pair.duo_id, run["id"], other, guess(1))
        assert (await run_of(alice, pair.duo_id, run["id"]))["status"] == "waitingForPartner"
        for question in run["questionIds"]:
            last = await answered(bob, pair.duo_id, run["id"], question, guess(2))
        assert last["status"] == "completed"
        assert last["moment"]["kind"] == "guess_me"


# --- one answer each ---------------------------------------------------------------------------

PICKS = {"type": "hangout", "where": ["Coffee"], "mood": ["Chill"], "when": ["Evening"]}


async def test_a_first_hangout_is_checked_revealed_and_saved(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "first_hangout")
        for bad, field in (
            ({**PICKS, "where": []}, "where"),
            ({**PICKS, "mood": ["Chill", "Adventurous", "Spontaneous"]}, "mood"),
            ({**PICKS, "when": ["Midnight"]}, "when"),
            ({**PICKS, "where": ["Coffee", "Coffee"]}, "where"),
        ):
            response = await send_answer(alice, pair.duo_id, run["id"], "picks", bad)
            assert response.status_code == 422
            assert field in response.json()["fields"]
        await answered(alice, pair.duo_id, run["id"], "picks", PICKS)
        early = await alice.post(runs_url(pair.duo_id, run["id"], "save-plan"))
        assert early.status_code == 425
        await answered(bob, pair.duo_id, run["id"], "picks", {**PICKS, "when": ["Weekend"]})
        shown = (await reveal(bob, pair.duo_id, run["id"])).json()
        assert shown["mine"]["when"] == ["Weekend"]
        assert shown["theirs"] == {"where": ["Coffee"], "mood": ["Chill"], "when": ["Evening"]}
        saved = await alice.post(runs_url(pair.duo_id, run["id"], "save-plan"))
        assert saved.status_code == 200
        assert saved.json()["saved"] is True
        act_as(auth, pair.b.student)
        duo = (await get_duo(auth, pair.duo_id)).json()
        assert duo["savedPlanRunId"] == run["id"]


async def test_bingo_and_song_swap_use_catalogue_ids(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        bingo = await start(alice, pair.duo_id, "campus_bingo")
        for marks in ([], ["bingo-moon"], ["bingo-chai", "bingo-chai"]):
            response = await send_answer(
                alice, pair.duo_id, bingo["id"], "marks", {"type": "bingo", "marks": marks}
            )
            assert response.status_code == 422, marks
        await answered(
            alice, pair.duo_id, bingo["id"], "marks", {"type": "bingo", "marks": ["bingo-chai"]}
        )
        await answered(
            bob,
            pair.duo_id,
            bingo["id"],
            "marks",
            {"type": "bingo", "marks": ["bingo-chai", "bingo-fest"]},
        )
        assert (await reveal(alice, pair.duo_id, bingo["id"])).json()["theirs"] == [
            "bingo-chai",
            "bingo-fest",
        ]

        swap = await start(bob, pair.duo_id, "song_swap")
        unknown = await send_answer(
            bob, pair.duo_id, swap["id"], "pick", {"type": "track", "trackId": "trk-nope"}
        )
        assert unknown.status_code == 422
        await answered(
            bob, pair.duo_id, swap["id"], "pick", {"type": "track", "trackId": "trk-chai-2am"}
        )
        await answered(
            alice, pair.duo_id, swap["id"], "pick", {"type": "track", "trackId": "trk-long-walk"}
        )
        shown = (await reveal(alice, pair.duo_id, swap["id"])).json()
        assert (shown["mine"], shown["theirs"]) == ("trk-long-walk", "trk-chai-2am")


# --- what should we watch? ---------------------------------------------------------------------


def _movie(movie_id: str) -> dict[str, Any]:
    return {"type": "movie", "movieId": movie_id}


async def test_movie_pick_rounds_and_choosing(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "movie_pick")
        [first] = run["rounds"]
        options = first["optionIds"]
        assert len(options) == 4
        early = await alice.post(runs_url(pair.duo_id, run["id"], "rounds"), json={"after": 1})
        assert early.status_code == 425
        picked = await answered(alice, pair.duo_id, run["id"], "r1", _movie(options[0]))
        assert picked["status"] == "waitingForPartner"
        assert picked["rounds"][0] == {**first, "mine": options[0], "partnerPicked": False}
        seen_by_bob = await run_of(bob, pair.duo_id, run["id"])
        assert seen_by_bob["rounds"][0]["theirs"] is None
        assert seen_by_bob["rounds"][0]["partnerPicked"] is True
        both = await answered(bob, pair.duo_id, run["id"], "r1", _movie(options[1]))
        assert (both["rounds"][0]["mine"], both["rounds"][0]["theirs"]) == (options[1], options[0])
        rounds = await asyncio.gather(
            alice.post(runs_url(pair.duo_id, run["id"], "rounds"), json={"after": 1}),
            bob.post(runs_url(pair.duo_id, run["id"], "rounds"), json={"after": 1}),
        )
        seconds = [response.json()["rounds"] for response in rounds]
        assert len(seconds[0]) == len(seconds[1]) == 2
        second = seconds[0][1]["optionIds"]
        assert second == seconds[1][1]["optionIds"]
        assert not {options[0], options[1]} & set(second)
        not_picked = await alice.post(
            runs_url(pair.duo_id, run["id"], "choose"), json={"movieId": second[0]}
        )
        assert not_picked.status_code == 422
        await answered(alice, pair.duo_id, run["id"], "r2", _movie(second[2]))
        await answered(bob, pair.duo_id, run["id"], "r2", _movie(second[2]))
        chosen = await bob.post(
            runs_url(pair.duo_id, run["id"], "choose"), json={"movieId": second[2]}
        )
        assert chosen.status_code == 200
        body = chosen.json()
        assert body == {**body, "status": "completed", "chosenId": second[2], "together": True}
        assert body["moment"]["kind"] == "movie_pick"
        assert (await run_of(alice, pair.duo_id, run["id"]))["chosenId"] == second[2]


# --- who may play ------------------------------------------------------------------------------


async def test_only_members_of_an_open_duo_can_play(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "our_questions")
    async with client_of(auth, outsider) as stranger:
        assert (await stranger.get(runs_url(pair.duo_id))).status_code == 404
        answer = await send_answer(stranger, pair.duo_id, run["id"], "answer", text("Hello there"))
        assert answer.status_code == 404
    act_as(auth, pair.b.student)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": pair.a.student.public_id})
    assert blocked.status_code in (200, 201, 204), blocked.text
    async with client_of(auth, pair.a) as alice:
        assert (await alice.get(runs_url(pair.duo_id))).status_code == 410
        gone = await send_answer(alice, pair.duo_id, run["id"], "answer", text("Hello there"))
        assert gone.status_code == 410


async def test_matches_and_the_duo_show_an_activity_summary(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "song_swap")
        await answered(
            alice, pair.duo_id, run["id"], "pick", {"type": "track", "trackId": "trk-chai-2am"}
        )
        summary = (await alice.get("/v1/matches")).json()["items"][0]["activity"]
        assert summary == {"runs": 1, "readyAt": None}
        await answered(
            bob, pair.duo_id, run["id"], "pick", {"type": "track", "trackId": "trk-long-walk"}
        )
        ready = (await alice.get(f"/v1/duos/{pair.duo_id}")).json()["activity"]
        assert ready["runs"] == 1
        assert ready["readyAt"] is not None
        await reveal(bob, pair.duo_id, run["id"])
        assert (await alice.get(f"/v1/duos/{pair.duo_id}")).json()["activity"]["readyAt"] is None


async def test_nothing_about_answers_goes_into_the_outbox(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "our_questions")
        await answered(alice, pair.duo_id, run["id"], "answer", text("my secret garden"))
        await answered(bob, pair.duo_id, run["id"], "answer", text("his quiet corner"))
        await reveal(alice, pair.duo_id, run["id"])
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
        )
    ).all()
    assert [payload["change"] for payload in payloads] == [
        "started",
        "answered",
        "answered",
        "ready",
        "revealed",
    ]
    assert "secret" not in str(payloads)
    assert "quiet" not in str(payloads)


# --- helpers -----------------------------------------------------------------------------------


async def _count_changes(auth: AuthHarness, run_id: str, change: str) -> int:
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
        )
    ).all()
    return sum(1 for p in payloads if p["runId"] == run_id and p["change"] == change)


async def _moments(auth: AuthHarness, run_id: str) -> int:
    count = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run_id)
    )
    return int(count or 0)
