"""Rough Sketch rules: limits, turns, privacy, and the API contract (W2-10)."""

from __future__ import annotations

import json
import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, cast

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.errors import AppError
from app.db.enums import MomentKind
from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, Match, OutboxEvent
from app.modules.activities import service
from app.modules.activities.content import CONTENT, PRIVATE, PrivateContent
from app.modules.activities.rules import sketch
from tests.activities.conftest import (
    answered,
    run_of,
    runs_url,
    send_answer,
    start,
    word_guess,
)
from tests.activities.conftest import (
    sketch as drawing,
)
from tests.auth.conftest import AuthHarness, open_harness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import Socket, deliver, ready, subscribed


def _match() -> tuple[Match, uuid.UUID, uuid.UUID]:
    first, second = uuid.uuid4(), uuid.uuid4()
    low, high = sorted((first, second), key=str)
    return Match(id=uuid.uuid4(), user_low_id=low, user_high_id=high), first, second


def _problem(
    response: httpx.Response,
    status: int,
    code: str,
    fields: dict[str, str] | None = None,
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


def _private_words(words: tuple[str, ...]) -> PrivateContent:
    return PrivateContent(petals_words=PRIVATE.petals_words, sketch_words=words)


async def _record_events(socket: Socket, bodies: list[str]) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    while True:
        try:
            event = await socket.next(
                "activity:started",
                "activity:answered",
                "activity:completed",
                within=0.3,
            )
        except TimeoutError:
            return events
        bodies.append(json.dumps(event, ensure_ascii=False))
        events.append(event)


def test_sketch_limits_come_from_content() -> None:
    assert sketch.SketchLimits.from_content(CONTENT) == sketch.SketchLimits(
        600, 1000, 60_000, 24_576
    )
    assert sketch.SketchLimits.from_content(CONTENT) == sketch.LIMITS


def test_sketch_bytes_limit() -> None:
    with pytest.raises(AppError) as caught:
        sketch.check_strokes([[[1, 1, 1]] * 10], sketch.SketchLimits(600, 1000, 60_000, 50))
    assert caught.value.code == "answer_invalid"
    assert caught.value.fields == {"strokes": "too_large"}


def test_sketch_checks_run_in_order() -> None:
    too_many_and_out = [[[1001, 5, index] for index in range(601)]]
    with pytest.raises(AppError) as caught:
        sketch.check_strokes(too_many_and_out, sketch.LIMITS)
    assert caught.value.fields == {"strokes": "too_many_points"}

    out_of_bounds_and_time = [[[1001, 5, -1]]]
    with pytest.raises(AppError) as caught:
        sketch.check_strokes(out_of_bounds_and_time, sketch.LIMITS)
    assert caught.value.fields == {"strokes": "out_of_bounds"}


def test_sketch_guess_matching() -> None:
    for guess, word in (
        ("samosas", "Samosa"),
        (" SAMOSA! ", "Samosa"),
        ("water-bottle", "Water bottle"),
        ("libraries", "Library"),
        ("benches", "Bench"),
        ("glass", "Glasses"),
        ("Café", "Cafe"),
    ):
        assert sketch.matches(guess, word)

    for guess, word in (
        ("samos", "Samosa"),
        ("chai", "Samosa"),
        ("", "Samosa"),
        # A one- or two-letter "singular" isn't a guess at the word.
        ("bu", "Bus"),
        ("b", "Bs"),
    ):
        assert not sketch.matches(guess, word)


def test_sketch_words_do_not_repeat_in_a_duo(monkeypatch: pytest.MonkeyPatch) -> None:
    match, viewer, other = _match()
    words = ("Water Bottle", "Samosa", "Campus Bus")
    monkeypatch.setattr(sketch, "PRIVATE", _private_words(words), raising=False)
    earlier = [{"word": "waterbottle"}, {"word": "Campus Bus"}]

    for rand in (lambda n: 0, lambda n: n - 1):
        content = sketch.new_content(match, viewer, earlier, rand=rand)
        assert content["word"] == "Samosa"
        assert content["drawer"] == str(viewer)
        assert content["guesser"] == str(other)

    swapped = sketch.new_content(match, other, [], rand=lambda n: 0)
    assert swapped["drawer"] == str(other)
    assert swapped["guesser"] == str(viewer)

    fallback = sketch.new_content(
        match,
        viewer,
        [{"word": word} for word in words],
        rand=lambda n: n - 1,
    )
    assert fallback["word"] == words[-1]


async def test_sketch_word_is_the_drawers_alone(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        alice_again = await run_of(alice, pair.duo_id, run["id"])
        resumed_response = await bob.post(runs_url(pair.duo_id), json={"kind": "rough_sketch"})
        assert resumed_response.status_code == 200, resumed_response.text
        resumed = resumed_response.json()
        alice_after_resume = await run_of(alice, pair.duo_id, run["id"])
        bob_view = await run_of(bob, pair.duo_id, run["id"])

    word = run["word"]
    assert word in PRIVATE.sketch_words
    assert run["turn"] == "me"
    assert run["hasDrawing"] is False
    assert alice_again["word"] == word
    assert alice_after_resume["word"] == word
    assert bob_view["word"] is None
    assert bob_view["strokes"] is None
    assert bob_view["hasDrawing"] is False
    assert bob_view["turn"] == "them"
    assert f'"{word.casefold()}"' not in json.dumps(resumed).casefold()


async def test_sketch_strokes_reach_the_guesser_once_sent(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    strokes = [[[0, 0, 0], [500, 500, 400]], [[10, 990, 900]]]
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        stored_run = await auth.db.get(ActivityRun, uuid.UUID(run["id"]))
        assert stored_run is not None
        monkeypatch.setattr(
            service,
            "_now",
            lambda: stored_run.created_at + timedelta(seconds=61),
        )
        sent = await answered(alice, pair.duo_id, run["id"], "sketch", drawing(strokes))
        guesser = await run_of(bob, pair.duo_id, run["id"])

    expected = [{"points": stroke} for stroke in strokes]
    assert sent["strokes"] == expected
    assert sent["hasDrawing"] is True
    assert sent["turn"] == "them"
    assert guesser["strokes"] == expected
    assert guesser["hasDrawing"] is True
    assert guesser["turn"] == "me"


async def test_sketch_strokes_stay_out_of_the_run_list(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    strokes = [[[0, 0, 0], [100, 200, 100]]]
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        before = (await bob.get(runs_url(pair.duo_id))).json()["items"]
        assert before[0]["hasDrawing"] is False
        assert before[0]["strokes"] is None
        sent = await answered(alice, pair.duo_id, run["id"], "sketch", drawing(strokes))
        for client, turn in ((alice, "them"), (bob, "me")):
            listed = (await client.get(runs_url(pair.duo_id))).json()["items"]
            item = next(item for item in listed if item["id"] == run["id"])
            assert item["strokes"] is None
            assert item["hasDrawing"] is True
            assert item["turn"] == turn
        fetched = await run_of(bob, pair.duo_id, run["id"])

    expected = [{"points": strokes[0]}]
    assert sent["strokes"] == expected
    assert fetched["strokes"] == expected


async def test_sketch_listed_view_of_a_full_drawing_is_under_2_kb(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    strokes = [[[1000, 1000, 60_000]] for _ in range(600)]
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        sent = await answered(alice, pair.duo_id, run["id"], "sketch", drawing(strokes))
        listed = (await bob.get(runs_url(pair.duo_id))).json()["items"]
        item = next(item for item in listed if item["id"] == run["id"])
        fetched = await run_of(bob, pair.duo_id, run["id"])

    assert sent["status"] == "waitingForPartner"
    assert item["strokes"] is None
    assert item["hasDrawing"] is True
    assert len(json.dumps(item, separators=(",", ":"))) < 2048
    assert len(fetched["strokes"]) == 600


async def test_sketch_list_never_decrypts_the_drawing(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        await answered(
            alice,
            pair.duo_id,
            run["id"],
            "sketch",
            drawing([[[0, 0, 0]]]),
        )
        original = service._decrypt
        decrypted: list[str] = []

        def track_decrypt(cipher: Any, row: ActivityAnswer) -> dict[str, Any] | None:
            if row.round_key == "sketch":
                decrypted.append(row.round_key)
            return original(cipher, row)

        monkeypatch.setattr(service, "_decrypt", track_decrypt)
        listed = await bob.get(runs_url(pair.duo_id))
        assert listed.status_code == 200, listed.text
        assert decrypted == []
        fetched = await bob.get(runs_url(pair.duo_id, run["id"]))
        assert fetched.status_code == 200, fetched.text

    assert decrypted == ["sketch"]


async def test_sketch_strokes_stay_out_of_every_event(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    collected: list[dict[str, Any]] = []
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        run = await start(alice, pair.duo_id, "rough_sketch")
        await deliver(auth)
        collected.extend(
            [
                await alice_live.next("activity:started"),
                await bob_live.next("activity:started"),
            ]
        )

        await answered(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
        await deliver(auth)
        collected.extend(
            [
                await alice_live.next("activity:answered"),
                await bob_live.next("activity:answered"),
            ]
        )

        for number, guess in enumerate(("not a sketch", "still not it", "last wrong guess"), 1):
            await answered(
                bob,
                pair.duo_id,
                run["id"],
                f"g{number}",
                word_guess(guess),
            )
            await deliver(auth)
            event_type = "activity:completed" if number == 3 else "activity:answered"
            collected.extend(
                [
                    await alice_live.next(event_type),
                    await bob_live.next(event_type),
                ]
            )

    assert len(collected) == 10
    for event in collected:
        if "run" in event:
            assert event["run"]["strokes"] is None
            assert isinstance(event["run"]["hasDrawing"], bool)


_LIMIT_REFUSALS: tuple[tuple[dict[str, Any], int, str, dict[str, str] | None], ...] = (
    (
        drawing(
            [
                [[index % 1000, 5, index] for index in range(300)],
                [[index % 1000, 5, 300 + index] for index in range(301)],
            ]
        ),
        422,
        "answer_invalid",
        {"strokes": "too_many_points"},
    ),
    (drawing([[[1001, 5, 0]]]), 422, "answer_invalid", {"strokes": "out_of_bounds"}),
    (drawing([[[-1, 5, 0]]]), 422, "answer_invalid", {"strokes": "out_of_bounds"}),
    (drawing([[[5, 1001, 0]]]), 422, "answer_invalid", {"strokes": "out_of_bounds"}),
    (
        drawing([[[0, 0, 500], [1, 1, 400]]]),
        422,
        "answer_invalid",
        {"strokes": "time"},
    ),
    (
        drawing([[[0, 0, 900]], [[1, 1, 800]]]),
        422,
        "answer_invalid",
        {"strokes": "time"},
    ),
    (drawing([[[0, 0, 60_001]]]), 422, "answer_invalid", {"strokes": "time"}),
    (drawing([[[0, 0, -1]]]), 422, "answer_invalid", {"strokes": "time"}),
    (
        {"type": "sketch", "strokes": [{"points": [[0, 0]]}]},
        422,
        "validation_failed",
        None,
    ),
    ({"type": "sketch", "strokes": []}, 422, "validation_failed", None),
    (
        drawing([[[index % 1000, 5, index] for index in range(601)]]),
        422,
        "validation_failed",
        None,
    ),
)


@pytest.mark.parametrize(
    ("answer", "status", "code", "fields"),
    _LIMIT_REFUSALS,
    ids=(
        "total-points-first",
        "x-too-large",
        "x-negative",
        "y-too-large",
        "time-decreases-in-stroke",
        "time-decreases-across-strokes",
        "time-exceeds-limit",
        "time-negative",
        "schema-point-shape",
        "schema-empty-strokes",
        "schema-stroke-point-cap",
    ),
)
async def test_sketch_refuses_a_drawing_over_the_limits(
    auth: AuthHarness,
    answer: dict[str, Any],
    status: int,
    code: str,
    fields: dict[str, str] | None,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "rough_sketch")
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "sketch", answer), status, code, fields
        )
        count = await auth.db.scalar(
            select(func.count())
            .select_from(ActivityAnswer)
            .where(ActivityAnswer.run_id == uuid.UUID(run["id"]))
        )

    assert count == 0


async def test_sketch_right_guess_ends_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        word = run["word"]
        await answered(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
        await answered(bob, pair.duo_id, run["id"], "g1", word_guess(f"not {word}"))
        final = await answered(bob, pair.duo_id, run["id"], "g2", word_guess(word))
        alice_view = await run_of(alice, pair.duo_id, run["id"])
        stored = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == uuid.UUID(run["id"]))
        )
        moments = (
            await auth.db.scalars(
                select(DuoMoment).where(
                    DuoMoment.run_id == uuid.UUID(run["id"]),
                    DuoMoment.kind == MomentKind.ROUGH_SKETCH,
                )
            )
        ).all()
        events = (
            await auth.db.scalars(
                select(OutboxEvent.payload)
                .where(OutboxEvent.topic == "activity.changed")
                .order_by(OutboxEvent.created_at, OutboxEvent.id)
            )
        ).all()
        games = await _games(alice, pair.duo_id)

    assert final["status"] == "completed"
    assert final["guessed"] is True
    assert final["guesses"] == [
        {"text": f"not {word}", "right": False},
        {"text": word, "right": True},
    ]
    assert final["turn"] is None
    assert final["word"] == word
    assert alice_view["word"] == word
    assert stored == {"guessed": True, "tries": 2}
    assert "winner" not in stored
    assert len(moments) == 1
    assert moments[0].kind is MomentKind.ROUGH_SKETCH
    changes = [event["change"] for event in events if event["runId"] == run["id"]]
    assert changes[:3] == ["started", "answered", "answered"]
    # The final answer and completion are emitted in one transaction. Their DB
    # timestamps tie, and UUIDv7's same-millisecond portion is random.
    assert sorted(changes[3:]) == ["answered", "completed"]
    summary = games["rough_sketch"]
    assert summary["played"] == 1
    assert summary["last"]["winner"] is None
    assert summary["last"]["summary"] is None
    assert summary["last"]["score"] is None
    assert summary["last"]["at"]


async def test_sketch_three_misses_end_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        word = run["word"]
        await answered(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
        final: dict[str, Any] | None = None
        for number, guess in enumerate(("not " + word, "still not " + word, "never " + word), 1):
            final = await answered(bob, pair.duo_id, run["id"], f"g{number}", word_guess(guess))
        assert final is not None
        rejected = await send_answer(bob, pair.duo_id, run["id"], "g4", word_guess("one more"))
        stored = await auth.db.scalar(
            select(ActivityRun.outcome).where(ActivityRun.id == uuid.UUID(run["id"]))
        )
        alice_view = await run_of(alice, pair.duo_id, run["id"])

    assert final["status"] == "completed"
    assert final["guessed"] is False
    assert final["turn"] is None
    assert final["word"] == word
    assert alice_view["word"] == word
    assert stored == {"guessed": False, "tries": 3}
    _problem(rejected, 409, "run_closed")


async def test_sketch_refusals(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]])),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "g1", word_guess("samosa")),
            409,
            "not_your_part",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", word_guess("samosa")),
            425,
            "not_ready",
        )

        first = await send_answer(
            alice,
            pair.duo_id,
            run["id"],
            "sketch",
            drawing([[[0, 0, 0]]]),
            "reuse-id-0001",
        )
        assert first.status_code == 201, first.text
        _problem(
            await send_answer(
                alice,
                pair.duo_id,
                run["id"],
                "sketch",
                drawing([[[1, 1, 1]]]),
                "reuse-id-0001",
            ),
            422,
            "client_command_id_reused",
        )
        _problem(
            await send_answer(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]])),
            409,
            "already_answered",
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g2", word_guess("samosa")),
            422,
            "answer_invalid",
            {"roundKey": "unknown"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", word_guess("   ")),
            422,
            "answer_invalid",
            {"text": "too_short"},
        )
        _problem(
            await send_answer(bob, pair.duo_id, run["id"], "g1", word_guess("a\u0007b")),
            422,
            "answer_invalid",
            {"text": "invalid"},
        )
        _problem(
            await send_answer(
                bob,
                pair.duo_id,
                run["id"],
                "g1",
                {"type": "letter", "letter": "A"},
            ),
            422,
            "answer_invalid",
            {"answer": "wrong_type"},
        )


async def test_sketch_retry_of_the_last_guess_after_the_end_is_a_retry(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        word = run["word"]
        await answered(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
        await answered(bob, pair.duo_id, run["id"], "g1", word_guess("not " + word))
        await answered(bob, pair.duo_id, run["id"], "g2", word_guess("still not " + word))
        last = await send_answer(
            bob,
            pair.duo_id,
            run["id"],
            "g3",
            word_guess("never " + word),
            "last-guess-0001",
        )
        assert last.status_code == 201, last.text
        retry = await send_answer(
            bob,
            pair.duo_id,
            run["id"],
            "g3",
            word_guess("never " + word),
            "last-guess-0001",
        )

    assert retry.status_code == 200, retry.text
    assert retry.json()["version"] == last.json()["version"]


async def test_sketch_an_ended_run_shows_the_word_and_no_turn(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "rough_sketch")
        ended = await bob.post(runs_url(pair.duo_id, run["id"], "end"))
        assert ended.status_code == 200, ended.text
        bob_view = await run_of(bob, pair.duo_id, run["id"])
        alice_view = await run_of(alice, pair.duo_id, run["id"])

    assert bob_view["status"] == "completed"
    assert bob_view["turn"] is None
    assert bob_view["guessed"] is None
    assert bob_view["word"] == run["word"]
    assert bob_view["hasDrawing"] is False
    assert bob_view["strokes"] is None
    assert alice_view["word"] == run["word"]


async def test_sketch_an_ended_runs_word_is_not_drawn_again(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    words = ("Samosa", "Campus bus")
    monkeypatch.setattr(sketch, "PRIVATE", _private_words(words), raising=False)
    monkeypatch.setattr(secrets, "randbelow", lambda upper: 0)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await start(alice, pair.duo_id, "rough_sketch")
        ended = await bob.post(runs_url(pair.duo_id, first["id"], "end"))
        assert ended.status_code == 200, ended.text
        second = await start(alice, pair.duo_id, "rough_sketch")

    assert first["word"] == words[0]
    assert second["word"] == words[1]


@dataclass
class _Seen:
    secrets: tuple[str, ...]
    bodies: list[str]

    def response(self, response: httpx.Response) -> dict[str, Any]:
        self.bodies.append(response.text)
        return cast(dict[str, Any], response.json())

    async def events(self, socket: Socket) -> list[dict[str, Any]]:
        return await _record_events(socket, self.bodies)

    def leaked(self) -> list[str]:
        received = "\n".join(self.bodies).casefold()
        return [secret for secret in self.secrets if secret.casefold() in received]


async def test_sketch_word_reaches_only_whom_it_should(
    db_engine: AsyncEngine,
    media_bucket: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    secret = "Quokka jamboree"
    monkeypatch.setattr(sketch, "PRIVATE", _private_words((secret,)), raising=False)
    async for auth in open_harness(db_engine, log_level="DEBUG"):
        pair = await matched_pair(auth)
        seen = _Seen((secret,), [])
        await subscribed(auth.app)
        async with (
            ready(auth.app, pair.b.student.cookies) as bob_live,
            client_of(auth, pair.a) as alice,
            client_of(auth, pair.b) as bob,
        ):
            run = await start(alice, pair.duo_id, "rough_sketch")
            await deliver(auth)
            seen.response(await bob.post(runs_url(pair.duo_id), json={"kind": "rough_sketch"}))
            seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
            seen.response(await bob.get(runs_url(pair.duo_id)))
            seen.response(await bob.get(f"/v1/duos/{pair.duo_id}"))
            seen.response(await bob.get("/v1/matches"))
            seen.response(
                await send_answer(bob, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
            )
            seen.response(
                await send_answer(bob, pair.duo_id, run["id"], "g1", word_guess("velvet otter"))
            )
            await seen.events(bob_live)
            assert seen.leaked() == []

            await answered(alice, pair.duo_id, run["id"], "sketch", drawing([[[0, 0, 0]]]))
            await deliver(auth)
            seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
            await seen.events(bob_live)
            assert seen.leaked() == []

            for number, guess in enumerate(
                ("velvet otter", "paper moon", "quiet bicycle"), start=1
            ):
                response = await send_answer(
                    bob, pair.duo_id, run["id"], f"g{number}", word_guess(guess)
                )
                seen.response(response)
                await deliver(auth)
                seen.response(await bob.get(runs_url(pair.duo_id, run["id"])))
                await seen.events(bob_live)

            assert seen.leaked() == [secret]
            payloads = (
                await auth.db.scalars(
                    select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")
                )
            ).all()
            outbox = json.dumps(payloads, ensure_ascii=False).casefold()
            assert secret.casefold() not in outbox
            assert '"strokes"' not in outbox
            answers = (
                await auth.db.scalars(
                    select(ActivityAnswer).where(ActivityAnswer.run_id == uuid.UUID(run["id"]))
                )
            ).all()
            assert len(answers) == 4

    output = capsys.readouterr()
    logs = (output.out + output.err).casefold()
    assert "activity-runs" in logs
    assert secret.casefold() not in logs
    assert "velvet otter" not in logs
