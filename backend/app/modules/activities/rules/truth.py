"""Truth or Dare (After dark): three turns each, alternating from the starter.

A turn is two answers from the turn's player: ``t<n>-pick`` (truth or dare; the
server draws that kind's next unused card from the run's own deck and stores it in
the answer) and then ``t<n>`` (a truth answered in 3-200 characters or skipped; a
dare done or skipped). The run's deck (six truths and six dares, unplayed by the Duo
first, in a ``secrets`` order) is drawn when the run starts, so a card is drawn once
and never re-rolled. The view shows a card only from its pick on, and nothing counts
skips (spec, Truth or Dare).
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Mapping, Sequence
from typing import Any, Final, Literal

from app.db.models import ActivityRun, Match
from app.modules.activities.content import PRIVATE
from app.modules.activities.rules.common import (
    Answers,
    Rand,
    answer_invalid,
    clean_text,
    not_your_part,
    side_of,
)
from app.modules.activities.schemas import (
    Answer,
    TodPickAnswer,
    TodReplyAnswer,
    TodTurnOut,
    TruthOrDareRunOut,
)

TURNS: Final = 6
TEXT_MIN: Final = 3
TEXT_MAX: Final = 200
_PICK = re.compile(r"t(\d+)-pick")
_REPLY = re.compile(r"t(\d+)")
_WORDS: Final = {card.id: card.prompt for card in (*PRIVATE.truths, *PRIVATE.dares)}

Choice = Literal["truth", "dare"]


def _shuffled(ids: Sequence[str], rand: Rand) -> list[str]:
    """Fisher-Yates with the server's randomness (``rand`` is ``secrets.randbelow``)."""
    out = list(ids)
    for i in range(len(out) - 1, 0, -1):
        j = rand(i + 1)
        out[i], out[j] = out[j], out[i]
    return out


def _deck(ids: Sequence[str], played: set[str], rand: Rand) -> list[str]:
    fresh = [card for card in ids if card not in played]
    seen = [card for card in ids if card in played]
    return (_shuffled(fresh, rand) + _shuffled(seen, rand))[:TURNS]


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]], *, rand: Rand
) -> dict[str, Any]:
    """Who goes first (the starter) and the run's deck, unplayed by this Duo first."""
    other = match.user_high_id if viewer == match.user_low_id else match.user_low_id
    played = {
        str(card)
        for content in earlier
        for key in ("truths", "dares")
        for card in content.get(key, [])
    }
    return {
        "order": [str(viewer), str(other)],
        "truths": _deck([card.id for card in PRIVATE.truths], played, rand),
        "dares": _deck([card.id for card in PRIVATE.dares], played, rand),
    }


def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    first, second = run.content["order"]
    return uuid.UUID(str(first)), uuid.UUID(str(second))


def player_of(run: ActivityRun, n: int) -> uuid.UUID:
    first, second = order_of(run)
    return first if n % 2 == 1 else second


def current(run: ActivityRun, answers: Answers) -> int | None:
    """The turn under way (1-6), or None once all six are answered."""
    for n in range(1, TURNS + 1):
        if (player_of(run, n), f"t{n}") not in answers:
            return n
    return None


def finished(run: ActivityRun, answers: Answers) -> bool:
    return current(run, answers) is None


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    n = current(run, answers)
    return None if n is None else player_of(run, n)


def _drawn(run: ActivityRun, answers: Answers, choice: Choice) -> list[str]:
    return [
        str(answer["card"])
        for (_member, key), answer in answers.items()
        if _PICK.fullmatch(key) and answer.get("choice") == choice
    ]


def clean(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers
) -> dict[str, Any]:
    if viewer not in order_of(run):
        raise not_your_part()
    stored = answers.get((viewer, round_key))
    if stored is not None:
        # A retry of the same command: the stored answer, if this is that answer.
        if isinstance(answer, TodPickAnswer) and answer.choice == stored.get("choice"):
            return stored
        if isinstance(answer, TodReplyAnswer) and answer.outcome == stored.get("outcome"):
            # The same words too (as stored, trimmed): a retry is the same answer.
            text = (answer.text or "").strip() or None
            if text == stored.get("text"):
                return stored
        raise answer_invalid("answer")
    n = current(run, answers)
    pick_turn = _PICK.fullmatch(round_key)
    found = pick_turn or _REPLY.fullmatch(round_key)
    if found is None or n is None or int(found.group(1)) != n:
        raise answer_invalid("roundKey", "unknown")
    if player_of(run, n) != viewer:
        raise not_your_part()
    picked = answers.get((viewer, f"t{n}-pick"))
    if pick_turn:
        if not isinstance(answer, TodPickAnswer):
            raise answer_invalid("answer", "wrong_type")
        deck = run.content["truths" if answer.choice == "truth" else "dares"]
        used = set(_drawn(run, answers, answer.choice))
        card = next(str(c) for c in deck if str(c) not in used)  # six of each, six turns
        return {"choice": answer.choice, "card": card}
    # A reply: only after its pick.
    if picked is None:
        raise answer_invalid("roundKey", "unknown")
    if not isinstance(answer, TodReplyAnswer):
        raise answer_invalid("answer", "wrong_type")
    allowed = {"answered", "skipped"} if picked["choice"] == "truth" else {"done", "skipped"}
    if answer.outcome not in allowed:
        raise answer_invalid("outcome")
    if answer.outcome == "answered":
        text = clean_text(
            answer.text or "", minimum=TEXT_MIN, maximum=TEXT_MAX, field="text", lines=False
        )
        return {"outcome": "answered", "text": text}
    if answer.text is not None:
        raise answer_invalid("text")
    return {"outcome": answer.outcome}


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    """No winner and no tally: playing it through is the whole of it."""
    return {}


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> TruthOrDareRunOut:
    turns: list[TodTurnOut] = []
    for n in range(1, TURNS + 1):
        player = player_of(run, n)
        picked = answers.get((player, f"t{n}-pick"))
        replied = answers.get((player, f"t{n}"))
        if picked is None:
            break
        turns.append(
            TodTurnOut(
                number=n,
                by=side_of(player, viewer),
                choice=picked["choice"],
                card=_WORDS[str(picked["card"])],
                outcome=replied["outcome"] if replied else None,
                text=replied.get("text") if replied else None,
            )
        )
    under_way = current(run, answers)
    return TruthOrDareRunOut(
        **base,
        kind="truth_or_dare",
        turns=turns,
        turn=None if under_way is None else side_of(player_of(run, under_way), viewer),
        turn_number=TURNS if under_way is None else under_way,
    )
