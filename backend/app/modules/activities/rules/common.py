"""What every activity's rules share: the kind groups, the problems an answer can
raise, the deal (least recently played first), and the round bookkeeping."""

from __future__ import annotations

import random
import unicodedata
import uuid
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime
from typing import Any, Final, Literal

from app.core.errors import AppError, conflict, too_early, unprocessable
from app.core.text import strip_invisible
from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.schemas import Side

# A ``secrets.randbelow``: a number in [0, n). Rules take it so tests can fix the draw.
Rand = Callable[[int], int]

CHOICE_KINDS: Final = frozenset({ActivityKind.THIS_OR_THAT, ActivityKind.WOULD_YOU_RATHER})
WRITTEN_KINDS: Final = frozenset({ActivityKind.OUR_QUESTIONS, ActivityKind.CAMPUS_MEMORY})
# One answer each, revealed together by AC3.
REVEAL_KINDS: Final = frozenset(
    {
        ActivityKind.OUR_QUESTIONS,
        ActivityKind.CAMPUS_MEMORY,
        ActivityKind.FIRST_HANGOUT,
        ActivityKind.SONG_SWAP,
    }
)
# Rounds a question id names, sealed until both have answered (reveal one at a time).
SEALED_ROUND_KINDS: Final = CHOICE_KINDS | {
    ActivityKind.WHO_MORE_LIKELY,
    ActivityKind.NEVER_HAVE_I_EVER,
    ActivityKind.WHO_MORE_LIKELY_AFTER_DARK,
    ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK,
}
CHOICE_KIND: Final[dict[ActivityKind, Literal["this_or_that", "would_you_rather"]]] = {
    ActivityKind.THIS_OR_THAT: "this_or_that",
    ActivityKind.WOULD_YOU_RATHER: "would_you_rather",
}
WRITTEN_KIND: Final[dict[ActivityKind, Literal["our_questions", "campus_memory"]]] = {
    ActivityKind.OUR_QUESTIONS: "our_questions",
    ActivityKind.CAMPUS_MEMORY: "campus_memory",
}
SINGLE_ROUND: Final[dict[ActivityKind, str]] = {
    ActivityKind.OUR_QUESTIONS: "answer",
    ActivityKind.CAMPUS_MEMORY: "answer",
    ActivityKind.FIRST_HANGOUT: "picks",
    ActivityKind.SONG_SWAP: "pick",
}

# Answers: (member, round key) → the stored (decrypted) answer.
Answers = Mapping[tuple[uuid.UUID, str], dict[str, Any]]


def answer_invalid(field: str, reason: str = "invalid") -> AppError:
    return unprocessable(
        "answer_invalid", "That answer doesn't fit this activity.", {field: reason}
    )


def not_ready() -> AppError:
    return too_early("not_ready", "Not yet: both of you need to answer first.")


def not_your_part() -> AppError:
    return conflict("not_your_part", "That part of the activity is the other person's.")


# --- the deal ----------------------------------------------------------------------------------


def fresh_order(
    ids: Sequence[str], last_seen: Mapping[str, datetime], rng: random.Random
) -> list[str]:
    """Every id once: ids never seen first, in random order; then seen ids, least
    recently seen first, ties in random order.

    ``rng`` is the server's ``secrets.SystemRandom()``; a test passes a seeded
    ``random.Random``. A run stores what it was dealt: nothing is dealt again from a seed.
    """
    shuffled = list(ids)
    rng.shuffle(shuffled)
    never = [i for i in shuffled if i not in last_seen]
    # A stable sort: ids last seen in the same run keep the shuffle's order.
    seen = sorted((i for i in shuffled if i in last_seen), key=last_seen.__getitem__)
    return never + seen


# --- checking an answer ------------------------------------------------------------------------


def clean_text(raw: str, *, minimum: int, maximum: int, field: str, lines: bool) -> str:
    text = strip_invisible(unicodedata.normalize("NFC", raw)).strip()
    if len(text) < minimum:
        raise answer_invalid(field, "too_short")
    if len(text) > maximum:
        raise answer_invalid(field, "too_long")
    allowed = {"\n"} if lines else set()
    if any(unicodedata.category(c) == "Cc" and c not in allowed for c in text):
        raise answer_invalid(field, "invalid")
    return text


def unique(values: Sequence[str], allowed: Sequence[str], field: str) -> list[str]:
    if len(set(values)) != len(values) or any(value not in allowed for value in values):
        raise answer_invalid(field)
    return list(values)


def movie_rounds(run: ActivityRun) -> list[list[str]]:
    return [list(options) for options in run.content.get("rounds", [])]


def round_keys(run: ActivityRun, viewer: uuid.UUID) -> list[str]:
    """The rounds ``viewer`` answers in this run, in order."""
    kind = run.kind
    if kind in SEALED_ROUND_KINDS or kind is ActivityKind.GUESS_ME:
        return [str(q) for q in run.content["questions"]]
    if kind is ActivityKind.MOVIE_PICK:
        return [f"r{n}" for n in range(1, len(movie_rounds(run)) + 1)]
    return [SINGLE_ROUND[kind]]


def answered(answers: Answers, member: uuid.UUID, key: str) -> bool:
    return (member, key) in answers


def round_revealed(answers: Answers, members: Sequence[uuid.UUID], key: str) -> bool:
    return all(answered(answers, member, key) for member in members)


def side_of(user_id: uuid.UUID, viewer: uuid.UUID) -> Side:
    return "me" if user_id == viewer else "them"
