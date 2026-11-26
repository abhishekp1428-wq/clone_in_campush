"""Petals rules, secrecy, turns, and API behavior (W2-08)."""

from __future__ import annotations

import json
import string
import uuid
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import ActivityKind, ActivityRunStatus, MomentKind
from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, Match, OutboxEvent
from app.modules.activities.content import PRIVATE, PetalsWord, PrivateContent
from app.modules.activities.rules import petals
from tests.activities.conftest import (
    answered,
    letter,
    run_of,
    runs_url,
    send_answer,
    start,
    word_pick,
)
from tests.auth.conftest import AuthHarness, open_harness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import Socket, deliver, ready, subscribed

_WORDS = (
    PetalsWord("PROXY", "campus slang"),
    PetalsWord("FACHCHA", "campus slang"),
    PetalsWord("BUNK", "campus slang"),
)


def _match() -> tuple[Match, uuid.UUID, uuid.UUID]:
    first, second = uuid.uuid4(), uuid.uuid4()
    low, high = sorted((first, second), key=str)
    return Match(id=uuid.uuid4(), user_low_id=low, user_high_id=high), first, second


def _run(setter: uuid.UUID, guesser: uuid.UUID) -> ActivityRun:
    return ActivityRun(
        id=uuid.uuid4(),
        match_id=uuid.uuid4(),
        kind=ActivityKind.PETALS,
        status=ActivityRunStatus.OPEN,
        started_by_id=setter,
        content={
            "setter": str(setter),
            "guesser": str(guesser),
            "offers": [{"word": word.word, "hint": word.hint} for word in _WORDS],
        },
        version=1,
    )


def _letters_not_in(word: str, count: int) -> list[str]:
    return sorted(set(string.ascii_uppercase) - set(word))[:count]


def _event_order(payload: dict[str, Any]) -> tuple[int, int]:
    change = payload["change"]
    if change == "started":
        return (0, 0)
    if change == "answered":
        key = str(payload["roundKey"])
        return (1, 0 if key == "word" else int(key[1:]))
    return (2, 0)


def _problem(
    response: httpx.Response, status: int, code: str, fields: dict[str, str] | None = None
) -> None:
    assert response.status_code == status, response.text
    body = response.json()
    assert body["code"] == code
    if fields is not None:
        assert body["fields"] == fields


async def _games(client: httpx.AsyncClient, duo_id: str) -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}")
    assert response.status_code == 200, response.text
    games: dict[str, Any] = response.json()["games"]
    return games


def test_petals_state() -> None:
    blank = petals.state_of("PROXY", [])
    assert blank.pattern == [None] * 5
    assert blank.wrong == 0
    assert not blank.found
    assert not blank.finished

    one_wrong = petals.state_of("PROXY", ["O", "E"])
    assert one_wrong.pattern == [None, None, "O", None, None]
    assert one_wrong.wrong == 1
    assert not one_wrong.found
    assert not one_wrong.finished

    found = petals.state_of("PROXY", ["P", "R", "O", "X", "Y"])
    assert found.found
    assert found.finished
    assert found.wrong == 0

    petals_gone = petals.state_of("BUNK", ["A", "C", "D", "E", "F", "G", "H"])
    assert petals_gone.wrong == 7
    assert petals_gone.finished
    assert not petals_gone.found

    repeated_letters = petals.state_of("FACHCHA", ["A", "C", "H", "F"])
    assert repeated_letters.found
    assert repeated_letters.pattern == list("FACHCHA")


def test_petals_offers_prefer_words_the_duo_has_not_been_offered() -> None:
    match, viewer, other = _match()
    words = PRIVATE.petals_words
    earlier = [
        {"offers": [{"word": word.word, "hint": word.hint} for word in words[3:30]]},
        {"offers": [{"word": word.word, "hint": word.hint} for word in words[30:]]},
    ]

    for rand in (lambda n: 0, lambda n: n - 1):
        run_content = petals.new_content(match, viewer, earlier, rand=rand)
        assert {offer["word"] for offer in run_content["offers"]} == {
            word.word for word in words[:3]
        }
        assert all(
            offer["hint"] == next(word.hint for word in words if word.word == offer["word"])
            for offer in run_content["offers"]
        )
        assert run_content["setter"] == str(viewer)
        assert run_content["guesser"] == str(other)

    all_seen = [{"offers": [{"word": word.word} for word in words]}]
    fallback = petals.new_content(match, viewer, all_seen, rand=lambda n: n - 1)
    assert len(fallback["offers"]) == 3
    assert len({offer["word"] for offer in fallback["offers"]}) == 3
    assert all(offer["word"] in {word.word for word in words} for offer in fallback["offers"])

    assert petals.WORD_KEY == "word"
    assert petals.guess_key(1) == "g1"
    assert petals.guess_key(26) == "g26"
    run = _run(viewer, other)
    answers = {
        (viewer, "word"): {"word": run.content["offers"][1]["word"]},
        (other, "g1"): {"letter": "A"},
        (other, "g2"): {"letter": "B"},
    }
    assert petals.roles_of(run) == (viewer, other)
    assert petals.picked_word(run, answers) == run.content["offers"][1]["word"]
    assert petals.guesses_of(run, answers) == ["A", "B"]


async def test_petals_offers_three_words_to_the_setter_only(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        alice_again = await run_of(alice, pair.duo_id, run["id"])
        resumed_response = await bob.post(runs_url(pair.duo_id), json={"kind": "petals"})
        assert resumed_response.status_code == 200, resumed_response.text
        resumed = resumed_response.json()
        alice_after_resume = await run_of(alice, pair.duo_id, run["id"])
        bob_view = await run_of(bob, pair.duo_id, run["id"])

    offers = run["offers"]
    assert len(offers) == 3
    assert len({offer["word"] for offer in offers}) == 3
    assert all({"word", "hint"} == set(offer) for offer in offers)
    assert all(offer["word"] in {word.word for word in PRIVATE.petals_words} for offer in offers)
    assert run["turn"] == "me"
    assert run["word"] is None
    assert run["pattern"] is None
    assert alice_again["offers"] == offers
    assert resumed["status"] == "waitingForPartner"
    assert alice_after_resume["offers"] == offers
    assert resumed["offers"] is None
    assert bob_view["offers"] is None
    assert bob_view["word"] is None
    assert bob_view["hint"] is None
    assert bob_view["pattern"] is None
    assert bob_view["turn"] == "them"
    assert bob_view["status"] == "waitingForPartner"


async def test_petals_word_never_reaches_the_guesser_before_the_end(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        picked = await answered(alice, pair.duo_id, run["id"], "word", word_pick(1))
        word = run["offers"][1]["word"]
        assert picked["word"] == word
        assert picked["offers"] is None
        assert picked["hint"] == run["offers"][1]["hint"]

        bob_view = await run_of(bob, pair.duo_id, run["id"])
        for offer in run["offers"]:
            assert f'"{offer["word"]}"' not in json.dumps(bob_view)
        assert bob_view["hint"] == run["offers"][1]["hint"]
        assert bob_view["pattern"] == [None] * len(word)

        for number, value in enumerate(sorted(set(word)), start=1):
            final = await answered(bob, pair.duo_id, run["id"], f"g{number}", letter(value))
        for offer in run["offers"]:
            if offer["word"] != word:
                assert f'"{offer["word"]}"' not in json.dumps(final)
        assert final["word"] == word


async def test_petals_refusals(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", letter("A")),
            425,
            "not_ready",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "word", word_pick(0)),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "g1", letter("A")),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "word", word_pick(3)),
            422,
            "validation_failed",
        )

        await answered(alice, pair.duo_id, run["id"], "word", word_pick(0))
        word = run["offers"][0]["word"]
        first, second = _letters_not_in(word, 2)
        accepted = await send_answer(
            bob, pair.duo_id, run["id"], "g1", letter(first), "reuse-id-0001"
        )
        assert accepted.status_code == 201, accepted.text
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", letter(second), "reuse-id-0001"),
            422,
            "client_command_id_reused",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", letter(second)),
            409,
            "already_answered",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g2", letter(first)),
            422,
            "answer_invalid",
            {"letter": "repeated"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g3", letter(second)),
            422,
            "answer_invalid",
            {"roundKey": "unknown"},
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "word", word_pick(0)),
            409,
            "already_answered",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g2", {"type": "letter", "letter": "a"}),
            422,
            "validation_failed",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g2", {"type": "move", "at": 0}),
            422,
            "answer_invalid",
            {"answer": "wrong_type"},
        )


async def test_petals_seven_wrong_letters_end_it_for_the_setter(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        await answered(alice, pair.duo_id, run["id"], "word", word_pick(1))
        word = run["offers"][1]["word"]
        wrong = _letters_not_in(word, 7)
        final: dict[str, Any] | None = None
        for number, value in enumerate(wrong, start=1):
            final = await answered(bob, pair.duo_id, run["id"], f"g{number}", letter(value))
        assert final is not None
        alice_view = await run_of(alice, pair.duo_id, run["id"])
        bob_view = await run_of(bob, pair.duo_id, run["id"])
        stored = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == uuid.UUID(run["id"]))
        )
        moments = (
            await auth.db.scalars(
                select(DuoMoment).where(
                    DuoMoment.run_id == uuid.UUID(run["id"]), DuoMoment.kind == MomentKind.PETALS
                )
            )
        ).all()
        payloads = (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        games = await _games(alice, pair.duo_id)
        closed = await send_answer(bob, pair.duo_id, run["id"], "g8", letter("Z"))

    assert bob_view["status"] == "completed"
    assert bob_view["winner"] == "them"
    assert bob_view["wrong"] == 7
    assert bob_view["word"] == word
    assert bob_view["turn"] is None
    assert alice_view["winner"] == "me"
    assert stored == {"winner": str(pair.a.student.user_id), "found": False, "wrong": 7}
    assert len(moments) == 1
    assert moments[0].kind is MomentKind.PETALS
    events = [payload for payload in payloads if payload["runId"] == run["id"]]
    assert [payload["change"] for payload in sorted(events, key=_event_order)] == [
        "started",
        "answered",
        *("answered" for _ in range(7)),
        "completed",
    ]
    assert games["petals"]["played"] == 1
    assert games["petals"]["last"]["winner"] == "me"
    assert games["petals"]["last"]["summary"] is None
    assert games["petals"]["last"]["score"] is None
    assert games["petals"]["last"]["at"]
    _problem(closed, 409, "run_closed")


async def test_petals_every_letter_found_wins_for_the_guesser(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        await answered(alice, pair.duo_id, run["id"], "word", word_pick(1))
        word = run["offers"][1]["word"]
        final: dict[str, Any] | None = None
        for number, value in enumerate(sorted(set(word)), start=1):
            final = await answered(bob, pair.duo_id, run["id"], f"g{number}", letter(value))
        assert final is not None
        alice_view = await run_of(alice, pair.duo_id, run["id"])
        bob_view = await run_of(bob, pair.duo_id, run["id"])
        stored = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == uuid.UUID(run["id"]))
        )
        games = await _games(bob, pair.duo_id)

    assert bob_view["winner"] == "me"
    assert all(guess_out["hit"] for guess_out in bob_view["guesses"])
    assert bob_view["pattern"] == list(word)
    assert bob_view["wrong"] == 0
    assert alice_view["winner"] == "them"
    assert stored == {"winner": str(pair.b.student.user_id), "found": True, "wrong": 0}
    assert games["petals"]["last"] == {
        "winner": "me",
        "summary": None,
        "score": None,
        "at": games["petals"]["last"]["at"],
    }


async def test_petals_retry_of_the_last_letter_after_the_end_is_a_retry(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        await answered(alice, pair.duo_id, run["id"], "word", word_pick(0))
        word = run["offers"][0]["word"]
        letters = sorted(set(word))
        final_key = f"g{len(letters)}"
        final_letter = letters[-1]
        for number, value in enumerate(letters[:-1], start=1):
            await answered(bob, pair.duo_id, run["id"], f"g{number}", letter(value))
        first = await send_answer(
            bob, pair.duo_id, run["id"], final_key, letter(final_letter), "last-letter-0001"
        )
        assert first.status_code == 201, first.text
        retry = await send_answer(
            bob, pair.duo_id, run["id"], final_key, letter(final_letter), "last-letter-0001"
        )

    assert retry.status_code == 200, retry.text
    assert retry.json()["version"] == first.json()["version"]


async def test_petals_an_ended_run_shows_the_word_and_no_turn(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        offers = run["offers"]
        await answered(alice, pair.duo_id, run["id"], "word", word_pick(1))
        ended = await bob.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        bob_view = await run_of(bob, pair.duo_id, run["id"])

    assert bob_view["turn"] is None
    assert bob_view["winner"] is None
    assert bob_view["word"] == offers[1]["word"]
    for offer in (offers[0], offers[2]):
        assert f'"{offer["word"]}"' not in json.dumps(bob_view)


async def test_petals_ended_before_the_pick_shows_no_word(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "petals")
        ended = await bob.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        bob_view = await run_of(bob, pair.duo_id, run["id"])
        alice_view = await run_of(alice, pair.duo_id, run["id"])

    for key in ("word", "hint", "pattern", "offers"):
        assert bob_view[key] is None
        assert alice_view[key] is None


async def test_petals_an_ended_runs_offers_are_not_offered_again(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "petals")
        ended = await bob.post(runs_url(pair.duo_id, first["id"], "end"))
        assert ended.status_code == 200, ended.text
        second = await start(alice, pair.duo_id, "petals")

    assert {offer["word"] for offer in first["offers"]}.isdisjoint(
        {offer["word"] for offer in second["offers"]}
    )


class Seen:
    """Everything one member's app has received during a secrecy flow."""

    def __init__(self, secrets: tuple[str, ...]) -> None:
        self.secrets = secrets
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
        received = "\n".join(self.bodies).casefold()
        return [secret for secret in self.secrets if secret.casefold() in received]


async def test_petals_words_reach_only_whom_they_should(
    db_engine: AsyncEngine,
    media_bucket: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    secrets = ("QUOKKAJAM", "ZEPHYRWICK", "JUXTAFLOP")
    monkeypatch.setattr(
        petals,
        "PRIVATE",
        PrivateContent(
            petals_words=(
                PetalsWord(secrets[0], "campus slang"),
                PetalsWord(secrets[1], "everyday word"),
                PetalsWord(secrets[2], "campus slang"),
            ),
            sketch_words=PRIVATE.sketch_words,
        ),
    )
    async for auth in open_harness(db_engine, log_level="DEBUG"):
        await _petals_secrecy_flow(auth, secrets)

    output = capsys.readouterr()
    logs = (output.out + output.err).casefold()
    assert "activity-runs" in logs
    assert all(secret.casefold() not in logs for secret in secrets)
    assert "velvet otter" not in logs.casefold()


async def _petals_secrecy_flow(auth: AuthHarness, secrets: tuple[str, ...]) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    seen = Seen(secrets)
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "petals")
        await deliver(auth)
        seen.response(await bob.post(runs_url(pair.duo_id), json={"kind": "petals"}))
        seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
        seen.response(await bob.get(runs_url(pair.duo_id)))
        seen.response(await bob.get(f"/v1/duos/{pair.duo_id}"))
        seen.response(await bob.get("/v1/matches"))
        seen.response(await send_answer(bob, pair.duo_id, run["id"], "g1", letter("A")))
        seen.response(await send_answer(bob, pair.duo_id, run["id"], "word", word_pick(0)))
        await seen.events(bob_live)
        assert seen.leaked() == []

        picked_index = next(
            i for i, offer in enumerate(run["offers"]) if offer["word"] == secrets[0]
        )
        picked = await answered(alice, pair.duo_id, run["id"], "word", word_pick(picked_index))
        assert picked["word"] == secrets[0]
        await deliver(auth)
        seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
        await seen.events(bob_live)
        before_finish = "\n".join(seen.bodies).casefold()
        assert all(secret.casefold() not in before_finish for secret in secrets)

        for number, value in enumerate(sorted(set(secrets[0])), start=1):
            response = await send_answer(bob, pair.duo_id, run["id"], f"g{number}", letter(value))
            seen.response(response)
            await deliver(auth)
            seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
            await seen.events(bob_live)

        assert secrets[0].casefold() in "\n".join(seen.bodies).casefold()
        assert seen.leaked() == [secrets[0]]
        payloads = (
            await auth.db.scalars(
                select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
            )
        ).all()
        outbox_text = json.dumps(payloads, ensure_ascii=False).casefold()
        assert all(secret.casefold() not in outbox_text for secret in secrets)
        assert '"strokes"' not in outbox_text

        rows = (
            await auth.db.scalars(
                select(ActivityAnswer).where(ActivityAnswer.run_id == uuid.UUID(run["id"]))
            )
        ).all()
        assert len(rows) == 1 + len(set(secrets[0]))
