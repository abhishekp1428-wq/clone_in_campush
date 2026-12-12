"""This or That, played as one hand (spec 8.2 and 9.1): ten cards answered in one
sitting, and nothing revealed to either member until both have answered all ten.

- **The deal.** Nine cards from nine different themes, then a tiebreak card shown
  last as "Last one" (Ruling 1: dealt at the start, not chosen from the splits).
- **The hand.** A run made since then carries ``"v": 2`` in its content. Before
  both have answered every card, a member sees their own picks and only *how
  many* the other has answered: never which, never what. Older runs (no ``v``)
  keep revealing one question at a time.
- **The flag** ("I'll defend this"): at most one pick per member per hand, revealed
  with that pick. Anywhere else (Would You Rather, an older run) it's refused.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any, Final, Protocol

from app.core.errors import conflict, unprocessable
from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.rules.common import Answers

# The content version of a run played as one hand.
HAND: Final = 2
# Cards from different themes before the tiebreaker; with it, the hand is
# ``content.json``'s ``thisOrThat.rounds`` (a test holds the two equal).
THEMED: Final = 9


class Card(Protocol):
    """A This or That card as the deal needs it."""

    @property
    def id(self) -> str: ...

    @property
    def theme(self) -> str: ...

    @property
    def tiebreak(self) -> bool: ...


def deal(order: Sequence[str], cards: Sequence[Card]) -> list[str]:
    """The hand, from ``order`` (every card id, the one to deal first first): the first
    card of each theme not yet dealt until there are nine, then the first tiebreak
    card. It never fails on a small pool: short of nine themes it takes the next
    cards whatever their theme, and with no tiebreak card the last is the next card
    not dealt."""
    known = {card.id: card for card in cards}
    ordered = [known[card_id] for card_id in order if card_id in known]
    plain = [card for card in ordered if not card.tiebreak]
    hand: list[str] = []
    themes: set[str] = set()
    for card in plain:
        if len(hand) < THEMED and card.theme not in themes:
            themes.add(card.theme)
            hand.append(card.id)
    for card in plain:
        if len(hand) < THEMED and card.id not in hand:
            hand.append(card.id)
    last = next((card.id for card in ordered if card.tiebreak), None)
    if last is None:
        last = next((card.id for card in ordered if card.id not in hand), None)
    return hand if last is None else [*hand, last]


def is_hand(run: ActivityRun) -> bool:
    """The run is played as one hand (a This or That run made since Wave 1)."""
    return run.kind is ActivityKind.THIS_OR_THAT and run.content.get("v") == HAND


def flagged(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, choice: int, answers: Answers
) -> dict[str, Any]:
    """A pick the member will defend, as it's stored: once per hand, and only in one.
    (A retry of the same flagged pick is the same pick, not a second flag.)"""
    if not is_hand(run):
        raise unprocessable(
            "flag_not_allowed",
            "Only a This or That pick can carry a flag.",
            {"flag": "not_allowed"},
        )
    if any(
        member == viewer and key != round_key and value.get("flag")
        for (member, key), value in answers.items()
    ):
        raise conflict("flag_used", "You've already flagged a pick this game.")
    return {"choice": choice, "flag": True}
