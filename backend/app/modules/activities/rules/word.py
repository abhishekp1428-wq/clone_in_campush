"""Word Battle: three racks of seven letters, each made from a seven-letter word. A
member opens a rack (``clocked``: that starts their 45 seconds) and sends the words
they made from it; the server keeps the ones that are real words made from the rack's
letters, each scored by its length. A rack is revealed once both have sent theirs, and
shows the seven-letter word it came from. A rack answered late counts for nothing.

From Abhishek's Campus Games engine (scores and dictionary), played on the Duo's own
clock instead of a shared one."""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta
from typing import Any, Final, Literal

from app.db.models import ActivityRun
from app.modules.activities.rules import clocked
from app.modules.activities.rules.common import Answers, Rand, answer_invalid, not_your_part
from app.modules.activities.rules.word_list import WORDS
from app.modules.activities.schemas import (
    Answer,
    NameTotalsOut,
    Side,
    WordPlayOut,
    WordRoundOut,
    WordRunOut,
    WordsAnswer,
)

ROUNDS: Final = 3
SECONDS: Final = 45
# A slow network's allowance: a rack answered within this past the clock still counts.
GRACE: Final = 3
POINTS: Final[Mapping[int, int]] = {3: 10, 4: 20, 5: 35, 6: 55, 7: 90}
# Common seven-letter words, each with plenty of shorter words in it.
RACK_WORDS: Final[tuple[str, ...]] = (
    "STARING",
    "PAINTER",
    "CHAPTER",
    "GARDENS",
    "STREAMS",
    "PLAYERS",
    "PLANETS",
    "SPARKLE",
    "TANGLED",
    "BLASTER",
    "DANCERS",
    "FORTUNE",
    "HARVEST",
    "LANTERN",
    "MIRACLE",
    "ROASTED",
    "CHARMED",
    "FRIENDS",
    "SILENCE",
    "CLIMBER",
    "TEACHER",
    "READING",
    "STUDENT",
    "MORNING",
    "CAPTAIN",
    "PICTURE",
    "WEATHER",
    "DIAMOND",
    "KITCHEN",
    "BALANCE",
    "CENTRAL",
    "ORANGES",
    "PARENTS",
    "SEATING",
    "SINGERS",
    "RAINBOW",
    "DRAGONS",
    "PLASTER",
    "TRAINER",
    "LEARNED",
    "CARPETS",
    "PRINTED",
    "SHELTER",
    "STADIUM",
)


def _base_of(word: str) -> list[str]:
    """The base words a regular ending could have come from (cats, boxes, cities,
    played, baked, stopped, playing, making, running)."""
    bases: list[str] = []
    if word.endswith("ies"):
        bases.append(word[:-3] + "y")
    if word.endswith("es") and word[:-2].endswith(("s", "x", "z", "ch", "sh", "o")):
        bases.append(word[:-2])
    if (
        word.endswith("s")
        and not word.endswith(("ss", "us"))
        and not word[:-1].endswith(("s", "x", "z", "ch", "sh"))
    ):
        bases.append(word[:-1])
    if word.endswith("ied"):
        bases.append(word[:-3] + "y")
    elif word.endswith("ed"):
        stem = word[:-2]
        if stem.endswith("e"):
            pass  # "-ed" after an e is never regular ("ateed")
        elif len(stem) >= 3 and stem[-1] == stem[-2] and stem[-1] not in "aeiouywx":
            bases.append(stem[:-1])  # stopped
        else:
            bases.append(stem)  # played
            bases.append(stem + "e")  # baked
    if word.endswith("ing"):
        stem = word[:-3]
        if len(stem) >= 3 and stem[-1] == stem[-2] and stem[-1] not in "aeiouywx":
            bases.append(stem[:-1])  # running
        else:
            bases.append(stem)  # playing
            bases.append(stem + "e")  # making
    return [base for base in bases if len(base) >= 3]


def valid(word: str) -> bool:
    """A real word: in the dictionary, or a regular ending on a word that is."""
    return word in WORDS or any(base in WORDS for base in _base_of(word))


def from_rack(word: str, letters: str) -> bool:
    return not (Counter(word) - Counter(letters.lower()))


def points_of(word: str) -> int:
    return POINTS.get(len(word), 0)


def new_content(
    members: tuple[uuid.UUID, uuid.UUID], earlier: Sequence[Mapping[str, Any]], *, rand: Rand
) -> dict[str, Any]:
    """Three racks, words this Duo hasn't had first, each shuffled by the server."""
    used = {rack["word"] for content in earlier for rack in content.get("racks", [])}
    fresh = [word for word in RACK_WORDS if word not in used]
    pool = fresh if len(fresh) >= ROUNDS else list(RACK_WORDS)
    racks: list[dict[str, str]] = []
    for _ in range(ROUNDS):
        word = pool.pop(rand(len(pool)))
        letters = list(word)
        for i in range(len(letters) - 1, 0, -1):
            j = rand(i + 1)
            letters[i], letters[j] = letters[j], letters[i]
        racks.append({"word": word, "letters": "".join(letters)})
    return {"members": [str(m) for m in members], "racks": racks}


def _rack(run: ActivityRun, n: int) -> dict[str, str]:
    rack: dict[str, str] = run.content["racks"][n - 1]
    return rack


def _accepted(raw: Sequence[str], letters: str) -> list[str]:
    seen: list[str] = []
    for entry in raw:
        word = entry.strip().lower()
        if (
            3 <= len(word) <= 7
            and word.isascii()
            and word.isalpha()
            and word not in seen
            and from_rack(word, letters)
            and valid(word)
        ):
            seen.append(word)
    return seen


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    if viewer not in clocked.members_of(run.content):
        raise not_your_part()
    n, opening = clocked.parse(key, ROUNDS)
    if opening:
        return clocked.clean_open(viewer, n, answer, answers, now)
    if not isinstance(answer, WordsAnswer):
        raise answer_invalid("answer", "wrong_type")
    stored = answers.get((viewer, key))
    words = _accepted(answer.words, _rack(run, n)["letters"])
    if stored is not None:
        # A late answer keeps what was sent, so a retry is still compared with it.
        if stored.get("late") and stored.get("submitted") == words:
            return dict(stored)
        return {"words": words, "late": False}
    clocked.require_open(viewer, n, answers)
    if clocked.late(viewer, n, answers, now, timedelta(seconds=SECONDS + GRACE)):
        return {"words": [], "late": True, "submitted": words}
    return {"words": words, "late": False}


def _plays(stored: Mapping[str, Any]) -> list[WordPlayOut]:
    return [WordPlayOut(word=w, points=points_of(w)) for w in stored.get("words", [])]


def totals_of(members: Sequence[uuid.UUID], answers: Answers) -> dict[uuid.UUID, int]:
    total = dict.fromkeys(members, 0)
    for n in clocked.revealed(members, answers, ROUNDS):
        for member in members:
            stored = answers[(member, clocked.round_key(n))]
            total[member] += sum(points_of(w) for w in stored["words"])
    return total


def finished(run: ActivityRun, answers: Answers) -> bool:
    return clocked.finished(clocked.members_of(run.content), answers, ROUNDS)


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    members = clocked.members_of(run.content)
    total = totals_of(members, answers)
    a, b = members
    winner = None if total[a] == total[b] else (a if total[a] > total[b] else b)
    return {
        "winner": None if winner is None else str(winner),
        "score": {str(member): points for member, points in total.items()},
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> WordRunOut:
    members = (viewer, partner)
    rounds: list[WordRoundOut] = []
    for n in clocked.revealed(members, answers, ROUNDS):
        key = clocked.round_key(n)
        mine, theirs = _plays(answers[(viewer, key)]), _plays(answers[(partner, key)])
        rack = _rack(run, n)
        rounds.append(
            WordRoundOut(
                rack=list(rack["letters"]),
                best=rack["word"],
                mine=mine,
                theirs=theirs,
                mine_points=sum(p.points for p in mine),
                theirs_points=sum(p.points for p in theirs),
            )
        )
    sealed, partner_answered = clocked.sealed_and_waiting(viewer, partner, answers, ROUNDS)
    open_n = clocked.open_round(viewer, answers, ROUNDS)
    total = totals_of(members, answers)
    done = clocked.finished(members, answers, ROUNDS) and "ended" not in (run.outcome or {})
    winner: Side | Literal["draw"] | None = None
    if done:
        winner = (
            "draw"
            if total[viewer] == total[partner]
            else ("me" if total[viewer] > total[partner] else "them")
        )
    return WordRunOut(
        **base,
        kind="word_battle",
        rounds_total=ROUNDS,
        seconds=SECONDS,
        open_round=open_n,
        open_rack=None if open_n is None else list(_rack(run, open_n)["letters"]),
        opened_at=None if open_n is None else clocked.opened_at(viewer, open_n, answers),
        rounds=rounds,
        sealed=sealed,
        sealed_plays=[_plays(answers[(viewer, clocked.round_key(n))]) for n in sealed],
        partner_answered=partner_answered,
        totals=NameTotalsOut(mine=total[viewer], theirs=total[partner]),
        winner=winner,
    )
