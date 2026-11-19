"""Shared context: what two students have in common, from their public answers.

The same rules the app used on the device (Phase 0 BR-37), now on the server,
so the reasons in "Why you're seeing them" come from the server's data. Each
signal has a weight that orders the deck. **Weights and scores never leave the
server**: responses carry only the kind of signal and the shared values, most
useful first, and the app words them.

Only public profile fields are compared: interests, vibes, campus rhythm, first
hangout, intent, program and year. Never red flags or anything private.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

SignalKind = Literal["hangout", "interests", "intention", "rhythm", "program", "year", "vibe"]

KIND_ORDER: tuple[SignalKind, ...] = (
    "hangout",
    "interests",
    "intention",
    "rhythm",
    "program",
    "year",
    "vibe",
)
# Open-ended intents say less about two people when they match, so they weigh less.
OPEN_ENDED_INTENTS = frozenset({"open_to_seeing_where_it_goes", "just_exploring"})

# The weights, doubled so every one is a whole number. Discover's order is
# computed in SQL from these same numbers (``discovery.service``), and a
# signal's weight here is half of them, so the reasons a card gives and the
# place it gets can't drift apart.
HANGOUT_FIRST, HANGOUT_EACH_MORE = 12, 1
INTERESTS_BY_COUNT = (7, 10, 13)  # one, two, three or more shared
INTENT_OPEN_ENDED, INTENT_SPECIFIC = 5, 11
RHYTHM_FIRST, RHYTHM_EACH_MORE = 8, 1
SAME_PROGRAM = 6
SAME_YEAR = 5
VIBE_FIRST, VIBE_EACH_MORE = 4, 1


def _counted(count: int, first: int, each_more: int) -> float:
    return (first + each_more * (count - 1)) / 2


@dataclass(frozen=True)
class Traits:
    """The public answers shared context compares. ``intent_id`` is None for an
    intent in the student's own words (two of those are never "the same")."""

    interests: Sequence[str] = field(default_factory=tuple)
    vibes: Sequence[str] = field(default_factory=tuple)
    campus_rhythm: Sequence[str] = field(default_factory=tuple)
    first_hangout: Sequence[str] = field(default_factory=tuple)
    intent_id: str | None = None
    program: str = ""
    year: str = ""


@dataclass(frozen=True)
class Signal:
    kind: SignalKind
    values: tuple[str, ...]
    weight: float  # internal only


def _overlap(theirs: Sequence[str], mine: Sequence[str]) -> tuple[str, ...]:
    """Their values that the viewer shares, in their order."""
    own = set(mine)
    return tuple(value for value in theirs if value in own)


def shared_signals(viewer: Traits, other: Traits) -> list[Signal]:
    """Everything ``viewer`` and ``other`` have in common, most useful first."""
    signals: list[Signal] = []

    hangouts = _overlap(other.first_hangout, viewer.first_hangout)
    if hangouts:
        weight = _counted(len(hangouts), HANGOUT_FIRST, HANGOUT_EACH_MORE)
        signals.append(Signal("hangout", hangouts, weight))

    interests = _overlap(other.interests, viewer.interests)
    if interests:
        weight = INTERESTS_BY_COUNT[min(len(interests), 3) - 1] / 2
        signals.append(Signal("interests", interests, weight))

    if viewer.intent_id is not None and viewer.intent_id == other.intent_id:
        open_ended = viewer.intent_id in OPEN_ENDED_INTENTS
        weight = (INTENT_OPEN_ENDED if open_ended else INTENT_SPECIFIC) / 2
        signals.append(Signal("intention", (viewer.intent_id,), weight))

    rhythms = _overlap(other.campus_rhythm, viewer.campus_rhythm)
    if rhythms:
        weight = _counted(len(rhythms), RHYTHM_FIRST, RHYTHM_EACH_MORE)
        signals.append(Signal("rhythm", rhythms, weight))

    if viewer.program and viewer.program == other.program and viewer.program != "Other":
        signals.append(Signal("program", (viewer.program,), SAME_PROGRAM / 2))

    if viewer.year and viewer.year == other.year:
        signals.append(Signal("year", (viewer.year,), SAME_YEAR / 2))

    vibes = _overlap(other.vibes, viewer.vibes)
    if vibes:
        signals.append(Signal("vibe", vibes, _counted(len(vibes), VIBE_FIRST, VIBE_EACH_MORE)))

    signals.sort(key=lambda signal: (-signal.weight, KIND_ORDER.index(signal.kind)))
    return signals


def relevance(signals: Sequence[Signal]) -> float:
    """The hidden ordering score (sum of weights). Never returned by the API."""
    return sum(signal.weight for signal in signals)
