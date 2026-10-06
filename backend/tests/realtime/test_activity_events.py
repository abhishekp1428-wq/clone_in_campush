"""Activities, live: a run starting, answers going in (never what), ready, revealed."""

from __future__ import annotations

from tests.activities.conftest import answered, choice, reveal, start, text
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed

ANSWERED_KEYS = {"type", "duoId", "runId", "kind", "roundKey", "by", "at"}


async def test_a_written_answer_goes_from_started_to_revealed_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "our_questions")
        await deliver(auth)
        started = await bob_live.next("activity:started")
        assert started["duoId"] == pair.duo_id
        assert started["run"]["id"] == run["id"]
        assert started["run"]["startedBy"] == "them"
        assert (await alice_live.next("activity:started"))["run"]["startedBy"] == "me"

        await answered(alice, pair.duo_id, run["id"], "answer", text("Sunsets from the roof."))
        await deliver(auth)
        heard = await bob_live.next("activity:answered")
        assert set(heard) == ANSWERED_KEYS  # who answered which part, nothing more
        assert heard == {**heard, "runId": run["id"], "roundKey": "answer", "by": "them"}
        assert (await alice_live.next("activity:answered"))["by"] == "me"

        await answered(bob, pair.duo_id, run["id"], "answer", text("The canteen at noon."))
        await deliver(auth)
        assert (await alice_live.next("activity:ready"))["runId"] == run["id"]
        await bob_live.next("activity:ready")

        await reveal(bob, pair.duo_id, run["id"])
        await deliver(auth)
        shown = await alice_live.next("activity:revealed")
        assert shown["run"]["theirs"] == "The canteen at noon."
        assert shown["run"]["mine"] == "Sunsets from the roof."
        assert shown["run"]["status"] == "completed"
        assert (await bob_live.next("activity:revealed"))["run"]["theirs"] == (
            "Sunsets from the roof."
        )


async def test_choice_rounds_reveal_live_and_the_game_completes(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "would_you_rather")
        first, *rest = run["questionIds"]
        await answered(alice, pair.duo_id, run["id"], first, choice(0))
        await answered(bob, pair.duo_id, run["id"], first, choice(1))
        await deliver(auth)
        shown = await alice_live.next("activity:revealed")
        assert shown["run"]["rounds"] == [{"questionId": first, "mine": 0, "theirs": 1}]
        for question in rest:
            await answered(alice, pair.duo_id, run["id"], question, choice(0))
            await answered(bob, pair.duo_id, run["id"], question, choice(0))
        await deliver(auth)
        done = await alice_live.next("activity:completed")
        assert done["run"]["status"] == "completed"
        assert done["run"]["moment"] is not None
