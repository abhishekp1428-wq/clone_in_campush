"""Server-authoritative Ludo engine (2 to 4 players)."""

from __future__ import annotations

import copy
import secrets
from typing import Any

# Main track has 52 cells (0..51). Each color enters at its start offset,
# walks 51 steps (0..50 on relative track), then 5 home-stretch cells (51..55),
# and finishes at 56 (home center). Yard/base is -1.
COLOR_NAMES = ("red", "green", "yellow", "blue")
START_OFFSET = {"red": 0, "green": 13, "yellow": 26, "blue": 39}
SAFE_GLOBAL_SQUARES = frozenset({0, 8, 13, 21, 26, 34, 39, 47})


class GameRuleError(ValueError):
    """Raised when a client sends an illegal game action."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def colors_for_count(count: int) -> list[str]:
    if count == 2:
        return ["red", "yellow"]
    if count == 3:
        return ["red", "green", "yellow"]
    if count == 4:
        return ["red", "green", "yellow", "blue"]
    raise ValueError(f"Unsupported Ludo player count: {count}")


def global_square(color: str, rel_pos: int) -> int | None:
    if rel_pos < 0 or rel_pos > 50:
        return None
    return (START_OFFSET[color] + rel_pos) % 52


def init_state(player_ids: list[str]) -> dict[str, Any]:
    colors = colors_for_count(len(player_ids))
    players = []
    for idx, uid in enumerate(player_ids):
        players.append(
            {
                "userId": uid,
                "seat": idx,
                "color": colors[idx],
                "tokens": [-1, -1, -1, -1],
                "forfeited": False,
                "finishedCount": 0,
            }
        )
    return {
        "players": players,
        "turnIndex": 0,
        "phase": "roll",  # "roll" | "move" | "finished"
        "dice": None,
        "consecutiveSixes": 0,
        "legalMoves": [],
        "winnerUserId": None,
        "lastEvent": "Match started! Roll the dice.",
        "turnNumber": 1,
    }


def _legal_moves(tokens: list[int], dice: int) -> list[int]:
    legal: list[int] = []
    for i, pos in enumerate(tokens):
        if pos == -1:
            if dice == 6:
                legal.append(i)
        elif 0 <= pos < 56 and pos + dice <= 56:
            legal.append(i)
    return legal


def _next_active_index(players: list[dict[str, Any]], current: int) -> int:
    total = len(players)
    for offset in range(1, total + 1):
        cand = (current + offset) % total
        if not players[cand]["forfeited"] and players[cand]["finishedCount"] < 4:
            return cand
    return current


def apply_action(
    raw_state: dict[str, Any],
    user_id: str,
    action: str,
    payload: dict[str, Any],
    *,
    rng_roll: int | None = None,
) -> tuple[dict[str, Any], dict[str, int], str | None]:
    """Applies a validated Ludo action.

    Returns ``(new_state, scores_by_user_id, winner_user_id)``.
    """
    state = copy.deepcopy(raw_state)
    if state["phase"] == "finished":
        raise GameRuleError("game_over", "This match has already finished.")

    players: list[dict[str, Any]] = state["players"]
    current_player = players[state["turnIndex"]]

    if action == "forfeit":
        for p in players:
            if p["userId"] == user_id:
                p["forfeited"] = True
                p["tokens"] = [-1, -1, -1, -1]
                break
        else:
            raise GameRuleError("not_a_player", "You are not seated in this room.")
        active = [p for p in players if not p["forfeited"] and p["finishedCount"] < 4]
        if len(active) <= 1:
            winner = active[0]["userId"] if active else None
            state["phase"] = "finished"
            state["winnerUserId"] = winner
            state["legalMoves"] = []
            state["lastEvent"] = "Opponent forfeited. Match complete!"
        elif current_player["userId"] == user_id:
            state["turnIndex"] = _next_active_index(players, state["turnIndex"])
            state["phase"] = "roll"
            state["dice"] = None
            state["consecutiveSixes"] = 0
            state["legalMoves"] = []
            state["turnNumber"] += 1
            state["lastEvent"] = "Player left. Turn advanced."
        scores = _scores(players, state["winnerUserId"])
        return state, scores, state["winnerUserId"]

    if current_player["userId"] != user_id:
        raise GameRuleError("not_your_turn", "Wait for your turn.")

    if action == "roll":
        if state["phase"] != "roll":
            raise GameRuleError("invalid_phase", "Move a token before rolling again.")
        dice = rng_roll if rng_roll is not None else (secrets.randbelow(6) + 1)
        if not 1 <= dice <= 6:
            raise GameRuleError("invalid_dice", "Invalid dice value.")
        state["dice"] = dice
        if dice == 6:
            state["consecutiveSixes"] += 1
            if state["consecutiveSixes"] >= 3:
                state["consecutiveSixes"] = 0
                state["legalMoves"] = []
                state["phase"] = "roll"
                state["turnIndex"] = _next_active_index(players, state["turnIndex"])
                state["turnNumber"] += 1
                state["lastEvent"] = (
                    f"{current_player['color'].title()} rolled three 6s in a row — turn passed!"
                )
                return state, _scores(players, None), None
        else:
            state["consecutiveSixes"] = 0

        legal = _legal_moves(current_player["tokens"], dice)
        if not legal:
            state["legalMoves"] = []
            state["phase"] = "roll"
            state["turnIndex"] = _next_active_index(players, state["turnIndex"])
            state["turnNumber"] += 1
            state["lastEvent"] = (
                f"{current_player['color'].title()} rolled {dice} with no legal moves."
            )
            return state, _scores(players, None), None

        state["legalMoves"] = legal
        state["phase"] = "move"
        state["lastEvent"] = f"{current_player['color'].title()} rolled a {dice}!"
        return state, _scores(players, None), None

    if action == "move":
        if state["phase"] != "move":
            raise GameRuleError("invalid_phase", "Roll the dice first.")
        token_idx = payload.get("tokenIndex")
        if not isinstance(token_idx, int) or token_idx not in state["legalMoves"]:
            raise GameRuleError("illegal_move", "That token cannot make that move.")
        dice = int(state["dice"])
        old_pos = current_player["tokens"][token_idx]
        new_pos = 0 if old_pos == -1 else old_pos + dice
        current_player["tokens"][token_idx] = new_pos

        captured_colors: list[str] = []
        g_sq = global_square(current_player["color"], new_pos)
        if g_sq is not None and g_sq not in SAFE_GLOBAL_SQUARES:
            for other in players:
                if other["userId"] == user_id or other["forfeited"]:
                    continue
                for idx, opp_pos in enumerate(other["tokens"]):
                    if global_square(other["color"], opp_pos) == g_sq:
                        other["tokens"][idx] = -1
                        captured_colors.append(other["color"])

        reached_home = new_pos == 56
        current_player["finishedCount"] = sum(1 for p in current_player["tokens"] if p == 56)

        if current_player["finishedCount"] == 4:
            state["phase"] = "finished"
            state["winnerUserId"] = user_id
            state["legalMoves"] = []
            state["lastEvent"] = (
                f"{current_player['color'].title()} brought all 4 tokens home and won!"
            )
            return state, _scores(players, user_id), user_id

        bonus_roll = dice == 6 or bool(captured_colors) or reached_home
        state["phase"] = "roll"
        state["legalMoves"] = []
        if not bonus_roll:
            state["dice"] = None
            state["consecutiveSixes"] = 0
            state["turnIndex"] = _next_active_index(players, state["turnIndex"])
            state["turnNumber"] += 1

        if captured_colors:
            state["lastEvent"] = (
                f"{current_player['color'].title()} captured {captured_colors[0]}! Bonus roll!"
            )
        elif reached_home:
            state["lastEvent"] = f"{current_player['color'].title()} reached Home! Bonus roll!"
        elif dice == 6:
            state["lastEvent"] = (
                f"{current_player['color'].title()} moved and gets a bonus roll for 6!"
            )
        else:
            state["lastEvent"] = f"{current_player['color'].title()} moved token {token_idx + 1}."

        return state, _scores(players, None), None

    raise GameRuleError("unknown_action", f"Unsupported Ludo action: {action}")


def _scores(players: list[dict[str, Any]], winner_id: str | None) -> dict[str, int]:
    result: dict[str, int] = {}
    for p in players:
        progress = sum(max(0, t + 1) for t in p["tokens"])
        bonus = 100 if p["userId"] == winner_id else 0
        result[p["userId"]] = progress + p["finishedCount"] * 25 + bonus
    return result
