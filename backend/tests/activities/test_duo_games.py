"""Chess, Ludo, Quiz Battle and Word Battle as Duo games: their rules, and two real
students playing them through the API."""

from __future__ import annotations

import collections
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.db.models import ActivityRun
from app.modules.activities import service
from app.modules.activities.rules import chess, ludo, quiz, word
from app.modules.activities.rules.quiz_bank import BY_ID
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

MOVE_AT = "2026-12-07T10:00:00+00:00"


def _square(name: str) -> int:
    return (8 - int(name[1])) * 8 + "abcdefgh".index(name[0])


def _chess_answers(order: tuple[uuid.UUID, uuid.UUID], moves: list[str]) -> dict[Any, Any]:
    answers: dict[Any, Any] = {}
    for n, move in enumerate(moves, start=1):
        answers[(order[(n - 1) % 2], f"m{n}")] = {
            "from": _square(move[:2]),
            "to": _square(move[2:4]),
            "promotion": move[4:] or None,
            "madeAt": MOVE_AT,
        }
    return answers


def _move(text: str) -> dict[str, Any]:
    answer: dict[str, Any] = {
        "type": "chess_move",
        "fromSquare": _square(text[:2]),
        "toSquare": _square(text[2:4]),
    }
    if text[4:]:
        answer["promotion"] = text[4:]
    return answer


# --- the rules ---------------------------------------------------------------------------------


def test_chess_knows_mate_stalemate_draws_and_special_moves() -> None:
    order = (uuid.uuid4(), uuid.uuid4())

    def play(moves: list[str]) -> chess.ChessState:
        return chess.replay(order, _chess_answers(order, moves))

    assert len(play([]).legal) == 20
    mate = play(["f2f3", "e7e5", "g2g4", "d8h4"])
    assert (mate.result, mate.winner) == ("checkmate", "b")
    castled = play(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1"])
    assert (castled.board[7][6], castled.board[7][5]) == ("wK", "wR")
    passant = play(["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"])
    assert passant.board[3][3] is None
    assert passant.played[-1].captured == "bP"
    promoted = play(["h2h4", "g7g5", "h4g5", "h7h6", "g5h6", "f8g7", "h6g7", "a7a6", "g7h8q"])
    assert promoted.board[0][7] == "wQ"
    shuffle = ["g1f3", "g8f6", "f3g1", "f6g8"] * 2
    assert play(shuffle).result == "repetition"
    stalemate = play(
        [
            "e2e3",
            "a7a5",
            "d1h5",
            "a8a6",
            "h5a5",
            "h7h5",
            "h2h4",
            "a6h6",
            "a5c7",
            "f7f6",
            "c7d7",
            "e8f7",
            "d7b7",
            "d8d3",
            "b7b8",
            "d3h7",
            "b8c8",
            "f7g6",
            "c8e6",
        ]
    )
    assert (stalemate.result, stalemate.winner) == ("stalemate", None)


def test_ludo_dice_are_even_and_every_game_ends() -> None:
    counts = collections.Counter(ludo.roll("cd" * 16, k) for k in range(1, 30_001))
    assert set(counts) == {1, 2, 3, 4, 5, 6}
    assert all(4_500 < n < 5_500 for n in counts.values())

    red, yellow = uuid.uuid4(), uuid.uuid4()
    for _ in range(20):
        seed = secrets.token_hex(16)
        answers: dict[Any, Any] = {}
        state = ludo.replay((red, yellow), seed, answers)
        while state.winner is None:
            assert state.mover is not None
            assert state.key is not None
            assert state.choices
            answers[(state.mover, state.key)] = {"token": state.choices[0]}
            state = ludo.replay((red, yellow), seed, answers)
        assert all(pos == ludo.HOME for pos in state.tokens[state.winner])


def test_ludo_takes_a_token_off_a_shared_square_but_not_a_safe_one() -> None:
    assert ludo.track_square("red", 26) == 26 == ludo.track_square("yellow", 0)
    assert 26 in ludo.SAFE
    assert ludo.track_square("red", 30) == ludo.track_square("yellow", 4) == 30
    assert ludo.track_square("red", 51) is None


def test_quiz_points_reward_right_and_fast() -> None:
    question = BY_ID["q12"]
    right = question["correct"]
    assert quiz.points_for(question, right, timedelta(seconds=1)) == 15
    assert quiz.points_for(question, right, timedelta(seconds=7)) == 13
    assert quiz.points_for(question, right, timedelta(seconds=15)) == 10
    assert quiz.points_for(question, (right + 1) % 4, timedelta(seconds=1)) == 0


def test_word_takes_real_words_and_their_regular_endings() -> None:
    for real in ("cats", "boxes", "cities", "played", "baked", "stopped", "making", "running"):
        assert word.valid(real), real
    for made_up in ("ateed", "boxs", "zzzq"):
        assert not word.valid(made_up), made_up
    assert word.from_rack("rain", "STARING")
    assert not word.from_rack("rainy", "STARING")
    for rack in word.RACK_WORDS:
        assert word.valid(rack.lower()), rack


# --- through the API ---------------------------------------------------------------------------


async def test_chess_is_played_move_by_move_and_mate_ends_it(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "chess")
        assert run["color"] == "white"
        assert run["turn"] == "me"
        assert len(run["legal"]) == 20
        assert (await run_of(bob, pair.duo_id, run["id"]))["legal"] == []

        illegal = await send_answer(alice, pair.duo_id, run["id"], "m1", _move("e2e5"))
        assert illegal.status_code == 422
        assert illegal.json()["fields"] == {"move": "illegal"}
        early = await send_answer(bob, pair.duo_id, run["id"], "m1", _move("e7e5"))
        assert early.status_code == 409

        for n, (client, move) in enumerate(
            [(alice, "f2f3"), (bob, "e7e5"), (alice, "g2g4"), (bob, "d8h4")], start=1
        ):
            last = await answered(client, pair.duo_id, run["id"], f"m{n}", _move(move))
        assert last["status"] == "completed"
        assert (last["result"], last["winner"]) == ("checkmate", "me")
        mine = await run_of(alice, pair.duo_id, run["id"])
        assert mine["winner"] == "them"
        assert mine["moves"][-1]["check"] is True

        # The colours swap: Bob is white in the next game.
        again = await start(alice, pair.duo_id, "chess")
        assert again["color"] == "black"


async def test_chess_resign_gives_the_game_away(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "chess")
        done = await answered(bob, pair.duo_id, run["id"], "resign", {"type": "resign"})
        assert (done["status"], done["result"], done["winner"]) == ("completed", "resigned", "them")


async def test_ludo_is_played_to_the_end_without_seeing_the_seed(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "ludo")
        assert "seed" not in str(run)
        assert run["color"] == "red"
        clients = (alice, bob)
        current = run
        for _ in range(400):
            if current["status"] == "completed":
                break
            for client in clients:
                view = await run_of(client, pair.duo_id, run["id"])
                if view["key"] is not None:
                    current = await answered(
                        client,
                        pair.duo_id,
                        run["id"],
                        view["key"],
                        {"type": "token", "token": view["choices"][0]},
                    )
                    break
        assert current["status"] == "completed"
        assert current["winner"] in ("me", "them")


async def _content(auth: AuthHarness, run_id: str) -> dict[str, Any]:
    run = await auth.db.get(ActivityRun, uuid.UUID(run_id))
    assert run is not None
    await auth.db.refresh(run)
    return dict(run.content)


async def test_quiz_battle_reveals_a_question_only_once_both_answered(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    fixed = datetime(2026, 12, 7, 18, 0, tzinfo=UTC)
    monkeypatch.setattr(service, "_now", lambda: fixed)
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "quiz_battle")
        assert run["openQuestion"] is None
        assert run["roundsTotal"] == 7
        questions = (await _content(auth, run["id"]))["questions"]

        opened = await answered(alice, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        assert opened["openQuestion"]["prompt"] == BY_ID[questions[0]]["prompt"]
        right = BY_ID[questions[0]]["correct"]
        sealed = await answered(
            alice, pair.duo_id, run["id"], "r1", {"type": "quiz", "choice": right}
        )
        assert sealed["sealed"] == [1]
        assert sealed["rounds"] == []
        # Bob hasn't opened it: he isn't shown the question, let alone the answer.
        assert (await run_of(bob, pair.duo_id, run["id"]))["openQuestion"] is None

        for n, q in enumerate(questions, start=1):
            for client in [alice, bob] if n > 1 else [bob]:
                await answered(client, pair.duo_id, run["id"], f"r{n}-open", {"type": "open"})
                wrong = (BY_ID[q]["correct"] + 1) % 4
                choice = BY_ID[q]["correct"] if client is alice else wrong
                last = await answered(
                    client, pair.duo_id, run["id"], f"r{n}", {"type": "quiz", "choice": choice}
                )
        assert last["status"] == "completed"
        mine = await run_of(alice, pair.duo_id, run["id"])
        assert mine["totals"] == {"mine": 105, "theirs": 0}
        assert mine["winner"] == "me"
        assert mine["rounds"][0]["correct"] == right


async def test_quiz_battle_counts_a_late_answer_as_none(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = [datetime(2026, 12, 7, 18, 0, tzinfo=UTC)]
    monkeypatch.setattr(service, "_now", lambda: now[0])
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "quiz_battle")
        first = BY_ID[(await _content(auth, run["id"]))["questions"][0]]
        await answered(alice, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        now[0] += timedelta(seconds=quiz.SECONDS + quiz.GRACE + 1)
        late = {"type": "quiz", "choice": first["correct"]}
        await answered(alice, pair.duo_id, run["id"], "r1", late)
        await answered(bob, pair.duo_id, run["id"], "r1-open", {"type": "open"})
        await answered(bob, pair.duo_id, run["id"], "r1", late)
        revealed = (await run_of(alice, pair.duo_id, run["id"]))["rounds"][0]
        assert revealed["mine"] is None
        assert revealed["minePoints"] == 0
        assert revealed["theirsPoints"] == 15
        # A round can't be answered before it's opened, nor opened out of order.
        refused = await send_answer(alice, pair.duo_id, run["id"], "r3-open", {"type": "open"})
        assert refused.status_code == 422


async def test_word_battle_keeps_only_real_words_from_the_rack(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    fixed = datetime(2026, 12, 7, 18, 0, tzinfo=UTC)
    monkeypatch.setattr(service, "_now", lambda: fixed)
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "word_battle")
        racks = (await _content(auth, run["id"]))["racks"]
        for n, rack in enumerate(racks, start=1):
            for client in (alice, bob):
                opened = await answered(
                    client, pair.duo_id, run["id"], f"r{n}-open", {"type": "open"}
                )
                assert sorted(opened["openRack"]) == sorted(rack["letters"])
                words = (
                    [rack["word"].lower(), "qzx", rack["word"].lower()] if client is alice else []
                )
                last = await answered(
                    client, pair.duo_id, run["id"], f"r{n}", {"type": "words", "words": words}
                )
        assert last["status"] == "completed"
        mine = await run_of(alice, pair.duo_id, run["id"])
        assert mine["rounds"][0]["mine"] == [{"word": racks[0]["word"].lower(), "points": 90}]
        assert mine["rounds"][0]["best"] == racks[0]["word"]
        assert mine["totals"] == {"mine": 270, "theirs": 0}
        assert mine["winner"] == "me"
