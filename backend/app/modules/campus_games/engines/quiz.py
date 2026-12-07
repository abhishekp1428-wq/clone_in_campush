"""Server-authoritative Quiz Battle engine (2 players, timed rounds, server scoring)."""

from __future__ import annotations

import copy
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from app.modules.campus_games.engines.ludo import GameRuleError

ROUNDS = 7
ROUND_SECONDS = 15

# Curated original trivia bank across campus life, tech, pop culture, logic & world.
QUESTION_BANK: list[dict[str, Any]] = [
    {
        "id": "q1",
        "category": "Tech & Science",
        "prompt": "Which HTTP status code specifically indicates 'I'm a teapot'?",
        "options": ["402", "418", "426", "451"],
        "correct": 1,
    },
    {
        "id": "q2",
        "category": "Tech & Science",
        "prompt": "What does 'SQL' stand for?",
        "options": [
            "Structured Query Language",
            "Sequential Query Logic",
            "System Queue Layer",
            "Standardized Query Link",
        ],
        "correct": 0,
    },
    {
        "id": "q3",
        "category": "Tech & Science",
        "prompt": "Which planet in our solar system has the most confirmed moons?",
        "options": ["Jupiter", "Saturn", "Uranus", "Neptune"],
        "correct": 1,
    },
    {
        "id": "q4",
        "category": "Tech & Science",
        "prompt": "In binary, what decimal number does 101010 represent?",
        "options": ["36", "40", "42", "44"],
        "correct": 2,
    },
    {
        "id": "q5",
        "category": "Tech & Science",
        "prompt": "Which element has the chemical symbol 'Au'?",
        "options": ["Silver", "Aluminum", "Argon", "Gold"],
        "correct": 3,
    },
    {
        "id": "q6",
        "category": "Tech & Science",
        "prompt": "Roughly how long does light take to travel from the Sun to Earth?",
        "options": ["8 seconds", "8 minutes", "8 hours", "80 minutes"],
        "correct": 1,
    },
    {
        "id": "q7",
        "category": "Campus Life",
        "prompt": "What is the Pomodoro technique's classic work-to-break ratio?",
        "options": [
            "25m work / 5m break",
            "40m work / 10m break",
            "15m work / 5m break",
            "50m work / 10m break",
        ],
        "correct": 0,
    },
    {
        "id": "q8",
        "category": "Campus Life",
        "prompt": "Which library classification system uses letters and numbers like 'QA76'?",
        "options": ["Dewey Decimal", "Library of Congress", "Universal Decimal", "ISBN"],
        "correct": 1,
    },
    {
        "id": "q9",
        "category": "Campus Life",
        "prompt": "What does 'GPA' stand for?",
        "options": [
            "General Performance Average",
            "Grade Point Average",
            "Graduated Percentage Assessment",
            "Guided Progress Analysis",
        ],
        "correct": 1,
    },
    {
        "id": "q10",
        "category": "Campus Life",
        "prompt": (
            "Which warm drink contains L-theanine, known for calm focus during late-night study?"
        ),
        "options": ["Espresso", "Matcha green tea", "Hot chocolate", "Ginger ale"],
        "correct": 1,
    },
    {
        "id": "q11",
        "category": "Word & Logic",
        "prompt": (
            "If all Bloops are Razzies and all Razzies are Lazzies, "
            "then all Bloops are definitely what?"
        ),
        "options": ["Lazzies", "Not Lazzies", "Only Razzies", "Cannot tell"],
        "correct": 0,
    },
    {
        "id": "q12",
        "category": "Word & Logic",
        "prompt": "What is the next number in the Fibonacci sequence: 1, 1, 2, 3, 5, 8, 13, ...?",
        "options": ["18", "20", "21", "24"],
        "correct": 2,
    },
    {
        "id": "q13",
        "category": "Word & Logic",
        "prompt": "Which word is an anagram of 'LISTEN'?",
        "options": ["TINSLE", "SILENT", "NESTLE", "STOLEN"],
        "correct": 1,
    },
    {
        "id": "q14",
        "category": "Word & Logic",
        "prompt": "How many faces does a standard dodecahedron have?",
        "options": ["8", "10", "12", "20"],
        "correct": 2,
    },
    {
        "id": "q15",
        "category": "Word & Logic",
        "prompt": "Which number is the only even prime number?",
        "options": ["0", "2", "4", "6"],
        "correct": 1,
    },
    {
        "id": "q16",
        "category": "India & World",
        "prompt": "Which city is known as the 'Silicon Valley of India'?",
        "options": ["Hyderabad", "Pune", "Bengaluru", "Chennai"],
        "correct": 2,
    },
    {
        "id": "q17",
        "category": "India & World",
        "prompt": "Which river flows through Paris?",
        "options": ["Thames", "Seine", "Danube", "Rhine"],
        "correct": 1,
    },
    {
        "id": "q18",
        "category": "India & World",
        "prompt": "Which country has the most time zones when including overseas territories?",
        "options": ["Russia", "USA", "France", "Canada"],
        "correct": 2,
    },
    {
        "id": "q19",
        "category": "India & World",
        "prompt": "ISRO's Chandrayaan-3 mission successfully landed near which region of the Moon?",
        "options": ["North Pole", "South Pole", "Sea of Tranquility", "Tycho Crater"],
        "correct": 1,
    },
    {
        "id": "q20",
        "category": "India & World",
        "prompt": "What is the smallest country in the world by land area?",
        "options": ["Monaco", "San Marino", "Vatican City", "Liechtenstein"],
        "correct": 2,
    },
    {
        "id": "q21",
        "category": "Pop Culture",
        "prompt": "In chess, how many total squares are on a standard chessboard?",
        "options": ["48", "56", "64", "72"],
        "correct": 2,
    },
    {
        "id": "q22",
        "category": "Pop Culture",
        "prompt": (
            "Which Studio Ghibli film won the Academy Award for Best Animated Feature in 2003?"
        ),
        "options": [
            "My Neighbor Totoro",
            "Princess Mononoke",
            "Spirited Away",
            "Howl's Moving Castle",
        ],
        "correct": 2,
    },
    {
        "id": "q23",
        "category": "Pop Culture",
        "prompt": "In music, how many semitones make up one octave?",
        "options": ["8", "10", "12", "14"],
        "correct": 2,
    },
    {
        "id": "q24",
        "category": "Pop Culture",
        "prompt": "Which programming language is named after a British comedy group?",
        "options": ["Ruby", "Python", "Perl", "Swift"],
        "correct": 1,
    },
    {
        "id": "q25",
        "category": "Tech & Science",
        "prompt": "What is the time complexity of binary search on a sorted array of size n?",
        "options": ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
        "correct": 1,
    },
    {
        "id": "q26",
        "category": "Tech & Science",
        "prompt": "Which gas makes up roughly 78% of Earth's atmosphere?",
        "options": ["Oxygen", "Carbon Dioxide", "Nitrogen", "Argon"],
        "correct": 2,
    },
    {
        "id": "q27",
        "category": "India & World",
        "prompt": "Which Indian mathematician is famous for the Hardy-Ramanujan number 1729?",
        "options": ["Aryabhata", "Srinivasa Ramanujan", "C.V. Raman", "Satyendra Nath Bose"],
        "correct": 1,
    },
    {
        "id": "q28",
        "category": "Word & Logic",
        "prompt": "A clock shows 3:15. What is the acute angle between the hour and minute hands?",
        "options": ["0 degrees", "7.5 degrees", "15 degrees", "22.5 degrees"],
        "correct": 1,
    },
]

_BY_ID = {q["id"]: q for q in QUESTION_BANK}


def init_state(player_ids: list[str], now: datetime | None = None) -> dict[str, Any]:
    if len(player_ids) != 2:
        raise ValueError("Quiz Battle requires 2 players.")
    now = now or datetime.now(UTC)
    pool = list(QUESTION_BANK)
    picked: list[dict[str, Any]] = []
    while len(picked) < ROUNDS and pool:
        idx = secrets.randbelow(len(pool))
        picked.append(pool.pop(idx))

    deadline = now + timedelta(seconds=ROUND_SECONDS)
    return {
        "players": player_ids,
        "questionIds": [q["id"] for q in picked],
        "round": 0,
        "phase": "question",  # "question" | "reveal" | "finished"
        "roundStartedAt": now.isoformat(),
        "roundDeadlineAt": deadline.isoformat(),
        "answers": {},  # "{round}:{uid}" -> {"choice": int, "points": int, "correct": bool}
        "scores": dict.fromkeys(player_ids, 0),
        "roundHistory": [],
        "winnerUserId": None,
        "lastEvent": "Round 1 started!",
    }


def _resolve_round_if_ready(
    state: dict[str, Any], now: datetime, *, force: bool = False
) -> tuple[bool, str | None, bool]:
    """Resolves the active round if both answered or deadline passed."""
    if state["phase"] != "question":
        return False, state["winnerUserId"], False

    rnd = state["round"]
    players: list[str] = state["players"]
    answers: dict[str, Any] = state["answers"]
    both_answered = all(f"{rnd}:{uid}" in answers for uid in players)
    deadline = datetime.fromisoformat(state["roundDeadlineAt"])
    timed_out = now >= deadline

    if not (both_answered or timed_out or force):
        return False, None, False

    q = _BY_ID[state["questionIds"][rnd]]
    summary: dict[str, Any] = {
        "round": rnd,
        "questionId": q["id"],
        "prompt": q["prompt"],
        "options": q["options"],
        "correctIndex": q["correct"],
        "playerResults": {},
    }
    for uid in players:
        entry = answers.get(f"{rnd}:{uid}")
        summary["playerResults"][uid] = entry or {"choice": None, "points": 0, "correct": False}
    state["roundHistory"].append(summary)

    if rnd + 1 >= len(state["questionIds"]):
        state["phase"] = "finished"
        s0 = state["scores"][players[0]]
        s1 = state["scores"][players[1]]
        if s0 > s1:
            winner = players[0]
            is_draw = False
        elif s1 > s0:
            winner = players[1]
            is_draw = False
        else:
            winner = None
            is_draw = True
        state["winnerUserId"] = winner
        state["lastEvent"] = "Quiz Battle complete!"
        return True, winner, is_draw

    state["phase"] = "reveal"
    state["lastEvent"] = f"Round {rnd + 1} revealed!"
    return True, None, False


def sync_tick(
    raw_state: dict[str, Any], now: datetime | None = None
) -> tuple[dict[str, Any], dict[str, int], str | None, bool, bool]:
    """Checks round timer expiration without requiring a client submission."""
    now = now or datetime.now(UTC)
    state = copy.deepcopy(raw_state)
    changed, winner, is_draw = _resolve_round_if_ready(state, now)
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
        raise GameRuleError("game_over", "This Quiz Battle has ended.")
    players: list[str] = state["players"]
    if user_id not in players:
        raise GameRuleError("not_a_player", "You are not playing in this Quiz Battle.")

    if action == "forfeit":
        opp = players[1] if players[0] == user_id else players[0]
        state["phase"] = "finished"
        state["winnerUserId"] = opp
        state["lastEvent"] = "Opponent left the Quiz Battle."
        return state, state["scores"], opp, False

    if action == "next_round":
        if state["phase"] == "question":
            _resolve_round_if_ready(state, now)
        if state["phase"] == "reveal":
            state["round"] += 1
            state["phase"] = "question"
            state["roundStartedAt"] = now.isoformat()
            state["roundDeadlineAt"] = (now + timedelta(seconds=ROUND_SECONDS)).isoformat()
            state["lastEvent"] = f"Round {state['round'] + 1} started!"
        return state, state["scores"], state["winnerUserId"], False

    if action == "answer":
        # First check if previous timer expired
        _resolve_round_if_ready(state, now)
        if state["phase"] != "question":
            return state, state["scores"], state["winnerUserId"], False

        rnd = state["round"]
        choice = payload.get("choice")
        if not isinstance(choice, int) or not 0 <= choice <= 3:
            raise GameRuleError("invalid_choice", "Choice must be between 0 and 3.")

        key = f"{rnd}:{user_id}"
        if key in state["answers"]:
            raise GameRuleError(
                "already_answered", "You already locked in your answer for this round."
            )

        q = _BY_ID[state["questionIds"][rnd]]
        deadline = datetime.fromisoformat(state["roundDeadlineAt"])
        remaining_ms = max(0, int((deadline - now).total_seconds() * 1000))
        correct = choice == q["correct"]
        points = 100 + int((remaining_ms / (ROUND_SECONDS * 1000)) * 50) if correct else 0
        state["answers"][key] = {"choice": choice, "points": points, "correct": correct}
        state["scores"][user_id] = state["scores"].get(user_id, 0) + points
        state["lastEvent"] = "Answer locked in!"

        _changed, winner, is_draw = _resolve_round_if_ready(state, now)
        return state, state["scores"], winner, is_draw

    raise GameRuleError("unknown_action", f"Unsupported Quiz Battle action: {action}")


def public_view(raw_state: dict[str, Any], viewer_id: str) -> dict[str, Any]:
    """Masks the current round's correct answer while the round is live."""
    state = copy.deepcopy(raw_state)
    rnd = state["round"]
    qid = state["questionIds"][rnd] if rnd < len(state["questionIds"]) else None
    q = _BY_ID.get(qid) if qid else None
    players: list[str] = state["players"]
    answers: dict[str, Any] = state["answers"]
    my_entry = answers.get(f"{rnd}:{viewer_id}")
    opp_answered = any(uid != viewer_id and f"{rnd}:{uid}" in answers for uid in players)

    return {
        "players": players,
        "round": rnd,
        "totalRounds": len(state["questionIds"]),
        "phase": state["phase"],
        "roundStartedAt": state["roundStartedAt"],
        "roundDeadlineAt": state["roundDeadlineAt"],
        "scores": state["scores"],
        "currentQuestion": (
            {
                "id": q["id"],
                "category": q["category"],
                "prompt": q["prompt"],
                "options": q["options"],
            }
            if q and state["phase"] != "finished"
            else None
        ),
        "myAnswer": my_entry["choice"] if my_entry else None,
        "opponentAnswered": opp_answered,
        "roundHistory": state["roundHistory"],
        "winnerUserId": state["winnerUserId"],
        "lastEvent": state["lastEvent"],
    }
