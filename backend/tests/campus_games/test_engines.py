"""Unit tests for server-authoritative Campus Games engines."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.modules.campus_games.engines import GameRuleError, chess, ludo, quiz, word


def test_ludo_yard_exit_safe_squares_capture_three_sixes_and_win() -> None:
    p1, p2 = "u1", "u2"
    state = ludo.init_state([p1, p2])
    assert state["players"][0]["color"] == "red"
    assert state["players"][1]["color"] == "yellow"

    # Non-six on all tokens in yard passes turn
    state, _, _ = ludo.apply_action(state, p1, "roll", {}, rng_roll=4)
    assert state["turnIndex"] == 1
    assert state["phase"] == "roll"

    # Turn enforcement
    with pytest.raises(GameRuleError, match="Wait for your turn"):
        ludo.apply_action(state, p1, "roll", {}, rng_roll=6)

    # P2 rolls 6, exits yard to pos 0 (global 26)
    state, _, _ = ludo.apply_action(state, p2, "roll", {}, rng_roll=6)
    assert state["phase"] == "move"
    assert state["legalMoves"] == [0, 1, 2, 3]
    state, _, _ = ludo.apply_action(state, p2, "move", {"tokenIndex": 0})
    assert state["players"][1]["tokens"][0] == 0
    assert state["turnIndex"] == 1  # bonus roll for 6

    # Two more 6s in a row -> 3rd 6 passes turn!
    state, _, _ = ludo.apply_action(state, p2, "roll", {}, rng_roll=6)
    state, _, _ = ludo.apply_action(state, p2, "move", {"tokenIndex": 0})
    assert state["players"][1]["tokens"][0] == 6
    state, _, _ = ludo.apply_action(state, p2, "roll", {}, rng_roll=6)
    assert state["turnIndex"] == 0  # forfeited 3rd 6

    # Safe square protection: Red global 8 vs Yellow global (26+47)%52 = 21 (SAFE!)
    state["players"][0]["tokens"][0] = 20
    state["players"][1]["tokens"][0] = 47
    state["turnIndex"] = 0
    state["phase"] = "roll"
    state, _, _ = ludo.apply_action(state, p1, "roll", {}, rng_roll=1)
    state, _, _ = ludo.apply_action(state, p1, "move", {"tokenIndex": 0})
    # Global 21 is a star safe square -> Yellow is NOT captured
    assert state["players"][1]["tokens"][0] == 47

    # Non-safe capture: Yellow at rel 48 (global 22), Red at rel 21 + 1 -> captures Yellow!
    state["players"][1]["tokens"][0] = 48
    state["turnIndex"] = 0
    state["phase"] = "roll"
    state, _, _ = ludo.apply_action(state, p1, "roll", {}, rng_roll=1)
    state, _, _ = ludo.apply_action(state, p1, "move", {"tokenIndex": 0})
    assert state["players"][1]["tokens"][0] == -1
    assert state["turnIndex"] == 0  # bonus roll on capture!

    # Win condition: 3 tokens at 56, 4th at 55, roll 1
    state["players"][0]["tokens"] = [56, 56, 56, 55]
    state["phase"] = "roll"
    state, scores, winner = ludo.apply_action(state, p1, "roll", {}, rng_roll=1)
    state, scores, winner = ludo.apply_action(state, p1, "move", {"tokenIndex": 3})
    assert state["phase"] == "finished"
    assert winner == p1
    assert scores[p1] > scores[p2]


def test_chess_scholars_mate_castling_and_illegal_moves() -> None:
    w, b = "white", "black"
    state = chess.init_state([w, b])

    # Illegal move rejected
    with pytest.raises(GameRuleError):
        chess.apply_action(state, w, "move", {"from": "e2", "to": "e5"})

    # Scholar's mate: 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? 4. Qxf7#
    moves = [
        (w, "e2", "e4"),
        (b, "e7", "e5"),
        (w, "f1", "c4"),
        (b, "b8", "c6"),
        (w, "d1", "h5"),
        (b, "g8", "f6"),
        (w, "h5", "f7"),
    ]
    winner = None
    for player, frm, to in moves:
        state, _, winner, is_draw = chess.apply_action(
            state, player, "move", {"from": frm, "to": to}
        )
        assert not is_draw

    assert state["status"] == "checkmate"
    assert winner == w


def test_chess_en_passant_and_castling() -> None:
    w, b = "white", "black"
    state = chess.init_state([w, b])
    seq = [
        (w, "e2", "e4"),
        (b, "a7", "a6"),
        (w, "e4", "e5"),
        (b, "d7", "d5"),
        (w, "e5", "d6"),  # en passant capture!
        (b, "a6", "a5"),
        (w, "g1", "f3"),
        (b, "a5", "a4"),
        (w, "f1", "e2"),
        (b, "a4", "a3"),
        (w, "e1", "g1"),  # kingside castling!
    ]
    for player, frm, to in seq:
        state, _, _, _ = chess.apply_action(state, player, "move", {"from": frm, "to": to})
    # White king at g1 (row 7, col 6), rook at f1 (row 7, col 5)
    assert state["board"][7][6] == "wK"
    assert state["board"][7][5] == "wR"
    # Black d5 pawn captured en passant
    assert "bP" in state["captured"]["w"]


def test_quiz_battle_masks_answers_and_scores_speed() -> None:
    p1, p2 = "u1", "u2"
    t0 = datetime(2026, 12, 6, 12, 0, 0, tzinfo=UTC)
    state = quiz.init_state([p1, p2], now=t0)
    view1 = quiz.public_view(state, p1)
    assert view1["currentQuestion"] is not None
    assert "correct" not in view1["currentQuestion"]

    qid = state["questionIds"][0]
    correct_idx = next(q["correct"] for q in quiz.QUESTION_BANK if q["id"] == qid)
    wrong_idx = (correct_idx + 1) % 4

    state, scores, _, _ = quiz.apply_action(
        state, p1, "answer", {"choice": correct_idx}, now=t0 + timedelta(seconds=2)
    )
    assert scores[p1] > 100
    # Duplicate answer rejected
    with pytest.raises(GameRuleError, match="already locked"):
        quiz.apply_action(
            state, p1, "answer", {"choice": correct_idx}, now=t0 + timedelta(seconds=3)
        )

    state, scores, _, _ = quiz.apply_action(
        state, p2, "answer", {"choice": wrong_idx}, now=t0 + timedelta(seconds=4)
    )
    assert state["phase"] == "reveal"
    assert scores[p2] == 0


def test_word_battle_validates_rack_dictionary_and_duplicates() -> None:
    p1, p2 = "u1", "u2"
    t0 = datetime(2026, 12, 6, 12, 0, 0, tzinfo=UTC)
    state = word.init_state([p1, p2], now=t0)
    state["racks"][0] = list("STARING")

    state, scores, _, _ = word.apply_action(
        state, p1, "submit_word", {"word": "star"}, now=t0 + timedelta(seconds=5)
    )
    assert scores[p1] == 20

    with pytest.raises(GameRuleError, match="already found"):
        word.apply_action(state, p1, "submit_word", {"word": "STAR"}, now=t0 + timedelta(seconds=6))

    with pytest.raises(GameRuleError, match="letters in the rack"):
        word.apply_action(state, p1, "submit_word", {"word": "jazz"}, now=t0 + timedelta(seconds=7))

    with pytest.raises(GameRuleError, match="word list"):
        word.apply_action(state, p1, "submit_word", {"word": "srta"}, now=t0 + timedelta(seconds=8))
