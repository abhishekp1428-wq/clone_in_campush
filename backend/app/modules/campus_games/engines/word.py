"""Server-authoritative Word Battle engine (2-4 players, timed rounds, server validation)."""

from __future__ import annotations

import copy
import secrets
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from app.modules.campus_games.engines.ludo import GameRuleError
from app.modules.campus_games.engines.words_data import RACKS, WORDS

ROUNDS = 3
ROUND_SECONDS = 45
POINTS_BY_LENGTH = {3: 10, 4: 20, 5: 35, 6: 55, 7: 90}


def _shuffled_rack(rack: str) -> list[str]:
    letters = list(rack)
    for i in range(len(letters) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        letters[i], letters[j] = letters[j], letters[i]
    return letters


def init_state(player_ids: list[str], now: datetime | None = None) -> dict[str, Any]:
    if not 2 <= len(player_ids) <= 4:
        raise ValueError("Word Battle requires 2 to 4 players.")
    now = now or datetime.now(UTC)
    pool = list(RACKS)
    racks: list[list[str]] = []
    for _ in range(ROUNDS):
        idx = secrets.randbelow(len(pool))
        racks.append(_shuffled_rack(pool.pop(idx)))

    deadline = now + timedelta(seconds=ROUND_SECONDS)
    return {
        "players": player_ids,
        "racks": racks,
        "round": 0,
        "phase": "playing",  # "playing" | "round_end" | "finished"
        "roundStartedAt": now.isoformat(),
        "roundDeadlineAt": deadline.isoformat(),
        "submissions": {uid: [] for uid in player_ids},  # current round words
        "allRounds": [],  # historical rounds
        "scores": dict.fromkeys(player_ids, 0),
        "winnerUserId": None,
        "lastEvent": "Round 1 — make as many words as you can!",
    }


def _close_round_if_expired(
    state: dict[str, Any], now: datetime, *, force: bool = False
) -> tuple[bool, str | None, bool]:
    if state["phase"] != "playing":
        return False, state["winnerUserId"], False
    deadline = datetime.fromisoformat(state["roundDeadlineAt"])
    if now < deadline and not force:
        return False, None, False

    rnd = state["round"]
    state["allRounds"].append(
        {
            "round": rnd,
            "rack": state["racks"][rnd],
            "submissions": copy.deepcopy(state["submissions"]),
        }
    )
    if rnd + 1 >= len(state["racks"]):
        state["phase"] = "finished"
        scores: dict[str, int] = state["scores"]
        top_score = max(scores.values())
        leaders = [uid for uid, sc in scores.items() if sc == top_score]
        winner = leaders[0] if len(leaders) == 1 else None
        is_draw = len(leaders) > 1
        state["winnerUserId"] = winner
        state["lastEvent"] = "Word Battle complete!"
        return True, winner, is_draw

    state["phase"] = "round_end"
    state["lastEvent"] = f"Round {rnd + 1} finished!"
    return True, None, False


def sync_tick(
    raw_state: dict[str, Any], now: datetime | None = None
) -> tuple[dict[str, Any], dict[str, int], str | None, bool, bool]:
    now = now or datetime.now(UTC)
    state = copy.deepcopy(raw_state)
    changed, winner, is_draw = _close_round_if_expired(state, now)
    return state, state["scores"], winner, is_draw, changed


def apply_action(
    raw_state: dict[str, Any],
    user_id: str,
    action: str,
    payload: dict[str, Any],
    *,
    now: datetime | None = None,
) -> tuple[dict[str, Any], dict[str, int], str | None, bool]:
    now = now or datetime.now(UTC)
    state = copy.deepcopy(raw_state)
    if state["phase"] == "finished":
        raise GameRuleError("game_over", "This Word Battle has ended.")
    players: list[str] = state["players"]
    if user_id not in players:
        raise GameRuleError("not_a_player", "You are not playing in this Word Battle.")

    if action == "forfeit":
        remaining = [uid for uid in players if uid != user_id]
        if len(remaining) == 1:
            winner = remaining[0]
            state["phase"] = "finished"
            state["winnerUserId"] = winner
            state["lastEvent"] = "Opponent left the Word Battle."
            return state, state["scores"], winner, False
        state["players"] = remaining
        state["lastEvent"] = "A player left the Word Battle."
        return state, state["scores"], None, False

    if action == "next_round":
        if state["phase"] == "playing":
            _close_round_if_expired(state, now)
        if state["phase"] == "round_end":
            state["round"] += 1
            state["phase"] = "playing"
            state["roundStartedAt"] = now.isoformat()
            state["roundDeadlineAt"] = (now + timedelta(seconds=ROUND_SECONDS)).isoformat()
            state["submissions"] = {uid: [] for uid in state["players"]}
            state["lastEvent"] = f"Round {state['round'] + 1} started!"
        return state, state["scores"], state["winnerUserId"], False

    if action == "submit_word":
        _close_round_if_expired(state, now)
        if state["phase"] != "playing":
            raise GameRuleError("round_ended", "Time's up for this round!")

        raw_word = payload.get("word")
        if not isinstance(raw_word, str):
            raise GameRuleError("invalid_word", "Enter a word.")
        word = raw_word.strip().lower()
        if not word.isalpha() or len(word) < 3 or len(word) > 7:
            raise GameRuleError("invalid_word", "Words must be 3 to 7 letters.")

        rack = state["racks"][state["round"]]
        rack_counts = Counter(ch.lower() for ch in rack)
        word_counts = Counter(word)
        if any(word_counts[ch] > rack_counts[ch] for ch in word_counts):
            raise GameRuleError("invalid_letters", "Use only the letters in the rack.")

        if word not in WORDS:
            raise GameRuleError("not_in_dictionary", f"'{word.upper()}' isn't in the word list.")

        existing = [entry["word"] for entry in state["submissions"][user_id]]
        if word in existing:
            raise GameRuleError("duplicate_word", f"You already found '{word.upper()}'.")

        pts = POINTS_BY_LENGTH.get(len(word), 90)
        state["submissions"][user_id].append({"word": word, "points": pts})
        state["scores"][user_id] = state["scores"].get(user_id, 0) + pts
        state["lastEvent"] = f"+{pts} pts for {word.upper()}!"
        return state, state["scores"], None, False

    raise GameRuleError("unknown_action", f"Unsupported Word Battle action: {action}")


def public_view(raw_state: dict[str, Any], viewer_id: str) -> dict[str, Any]:
    state = copy.deepcopy(raw_state)
    rnd = state["round"]
    rack = state["racks"][rnd] if rnd < len(state["racks"]) else []
    return {
        "players": state["players"],
        "round": rnd,
        "totalRounds": len(state["racks"]),
        "phase": state["phase"],
        "rack": rack,
        "roundStartedAt": state["roundStartedAt"],
        "roundDeadlineAt": state["roundDeadlineAt"],
        "scores": state["scores"],
        "myWords": state["submissions"].get(viewer_id, []),
        "submissionCounts": {uid: len(items) for uid, items in state["submissions"].items()},
        "allRounds": state["allRounds"],
        "winnerUserId": state["winnerUserId"],
        "lastEvent": state["lastEvent"],
    }
