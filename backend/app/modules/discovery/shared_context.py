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
        signals.append(Signal("hangout", hangouts, 6 + 0.5 * (len(hangouts) - 1)))

    interests = _overlap(other.interests, viewer.interests)
    if interests:
        weight = 6.5 if len(interests) >= 3 else 5.0 if len(interests) == 2 else 3.5
        signals.append(Signal("interests", interests, weight))

    if viewer.intent_id is not None and viewer.intent_id == other.intent_id:
        weight = 2.5 if viewer.intent_id in OPEN_ENDED_INTENTS else 5.5
        signals.append(Signal("intention", (viewer.intent_id,), weight))

    rhythms = _overlap(other.campus_rhythm, viewer.campus_rhythm)
    if rhythms:
        signals.append(Signal("rhythm", rhythms, 4 + 0.5 * (len(rhythms) - 1)))

    if viewer.program and viewer.program == other.program and viewer.program != "Other":
        signals.append(Signal("program", (viewer.program,), 3.0))

    if viewer.year and viewer.year == other.year:
        signals.append(Signal("year", (viewer.year,), 2.5))

    vibes = _overlap(other.vibes, viewer.vibes)
    if vibes:
        signals.append(Signal("vibe", vibes, 2 + 0.5 * (len(vibes) - 1)))

    signals.sort(key=lambda signal: (-signal.weight, KIND_ORDER.index(signal.kind)))
    return signals


def relevance(signals: Sequence[Signal]) -> float:
    """The hidden ordering score (sum of weights). Never returned by the API."""
    return sum(signal.weight for signal in signals)
