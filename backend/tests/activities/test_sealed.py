"""The contract: before a reveal, no response, event, error or log carries the other
member's answer. Alice answers every kind of activity; everything Bob's app
receives until then is searched for her answers, and so is the whole log."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.activities.conftest import (
    answered,
    choice,
    reveal,
    run_of,
    runs_url,
    send_answer,
    start,
    text,
)
from tests.auth.conftest import AuthHarness, open_harness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import Socket, deliver, ready, subscribed

SECRET_TEXT = "Zebra-crossing-7f3a secret spot"
SECRET_MEMORY = "Kiwi-lantern-91c2 memory"
SECRET_TRACK = "trk-orion-roof"
SECRET_MARK = "bingo-lost"
SECRET_WHERE = "Food hunt"
SECRETS = (SECRET_TEXT, SECRET_MEMORY, SECRET_TRACK, SECRET_MARK, SECRET_WHERE)


class Seen:
    """Everything one member's app has received."""

    def __init__(self) -> None:
        self.bodies: list[str] = []

    def response(self, response: httpx.Response) -> dict[str, Any]:
        self.bodies.append(response.text)
        body: dict[str, Any] = response.json()
        return body

    async def events(self, socket: Socket) -> None:
        while True:
            try:
                self.bodies.append(json.dumps(await socket.next(within=0.3), ensure_ascii=False))
            except TimeoutError:
                return

    def leaked(self) -> list[str]:
        return [secret for secret in SECRETS if any(secret in body for body in self.bodies)]


async def test_nothing_reveals_an_answer_before_both_are_in(
    db_engine: AsyncEngine, media_bucket: str, capsys: pytest.CaptureFixture[str]
) -> None:
    async for auth in open_harness(db_engine, log_level="DEBUG"):
        await _play(auth)
    output = capsys.readouterr()
    logs = output.out + output.err
    assert "activity-runs" in logs  # requests were logged...
    for secret in (SECRET_TEXT, SECRET_MEMORY, "Another thing."):
        assert secret not in logs  # ...never an answer, before or after the reveal


async def _play(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    duo = pair.duo_id
    seen = Seen()
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        written = await start(alice, duo, "our_questions")
        await answered(alice, duo, written["id"], "answer", text(SECRET_TEXT))
        memory = await start(alice, duo, "campus_memory")
        await answered(alice, duo, memory["id"], "answer", text(SECRET_MEMORY))
        swap = await start(alice, duo, "song_swap")
        await answered(alice, duo, swap["id"], "pick", {"type": "track", "trackId": SECRET_TRACK})
        bingo = await start(alice, duo, "campus_bingo")
        await answered(alice, duo, bingo["id"], "marks", {"type": "bingo", "marks": [SECRET_MARK]})
        hangout = await start(alice, duo, "first_hangout")
        picks = {
            "type": "hangout",
            "where": [SECRET_WHERE],
            "mood": ["Adventurous"],
            "when": ["After class"],
        }
        await answered(alice, duo, hangout["id"], "picks", picks)
        game = await start(alice, duo, "this_or_that")
        question = game["questionIds"][0]
        await answered(alice, duo, game["id"], question, choice(1))
        truths = await start(alice, duo, "two_truths")
        await answered(
            alice,
            duo,
            truths["id"],
            "statements",
            {
                "type": "statements",
                "statements": ["One thing.", "Another thing.", "A third."],
                "lieIndex": 2,
            },
        )
        movie = await start(alice, duo, "movie_pick")
        await answered(
            alice,
            duo,
            movie["id"],
            "r1",
            {"type": "movie", "movieId": movie["rounds"][0]["optionIds"][3]},
        )
        await deliver(auth)

        # Everything Bob can ask for, and every way of asking wrongly.
        listing = seen.response(await bob.get(runs_url(duo)))
        views = {run["kind"]: run for run in listing["items"]}
        for run_id in (written["id"], swap["id"], game["id"], truths["id"], movie["id"]):
            seen.response(await bob.get(runs_url(duo, run_id)))
        for kind in ("our_questions", "song_swap", "this_or_that", "two_truths"):
            seen.response(await bob.post(runs_url(duo), json={"kind": kind}))
        early = await reveal(bob, duo, written["id"])
        assert early.status_code == 425
        seen.response(early)
        wrong = await send_answer(bob, duo, written["id"], "answer", {"type": "text", "text": "x"})
        assert wrong.status_code == 422
        seen.response(wrong)
        seen.response(await bob.get(f"/v1/duos/{duo}"))
        seen.response(await bob.get("/v1/matches"))
        await seen.events(bob_live)

        assert seen.leaked() == []
        assert views["this_or_that"]["rounds"] == []
        assert views["this_or_that"]["sealed"] == []
        assert views["this_or_that"]["partnerAnswered"] == [question]
        assert views["two_truths"]["lieIndex"] is None
        assert views["two_truths"]["statements"] == ["One thing.", "Another thing.", "A third."]
        assert views["movie_pick"]["rounds"][0]["theirs"] is None
        for kind in (
            "our_questions",
            "campus_memory",
            "first_hangout",
            "campus_bingo",
            "song_swap",
        ):
            assert views[kind]["theirs"] is None, kind
            assert views[kind]["partnerAnswered"] is True, kind

        # Once both are in and it's revealed, Bob sees it (the search above could find it).
        await answered(bob, duo, written["id"], "answer", text("The library steps."))
        assert (await reveal(bob, duo, written["id"])).status_code == 200
        assert (await run_of(bob, duo, written["id"]))["theirs"] == SECRET_TEXT
