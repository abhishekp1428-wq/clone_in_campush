"""What every activity's rules share: the kind groups, the problems an answer can
raise, picking by a stable seed, and the round bookkeeping."""

from __future__ import annotations

import hashlib
import unicodedata
import uuid
from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any, Final, Literal, TypeVar

from app.core.errors import AppError, conflict, too_early, unprocessable
from app.core.text import strip_invisible
from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT
from app.modules.activities.schemas import Side

T = TypeVar("T")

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
        ActivityKind.CAMPUS_BINGO,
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
    ActivityKind.CAMPUS_BINGO: "marks",
    ActivityKind.SONG_SWAP: "pick",
}
STATEMENTS: Final = "statements"
GUESS: Final = "guess"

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


# --- picking -----------------------------------------------------------------------------------


def stable_hash(seed: str) -> int:
    return int.from_bytes(hashlib.sha256(seed.encode()).digest()[:4], "big")


def rotation(items: Sequence[T], seed: str) -> list[T]:
    """``items`` from a stable per-Duo starting point (the same seed, the same order)."""
    if not items:
        return []
    start = stable_hash(seed) % len(items)
    return [*items[start:], *items[:start]]


def unplayed_first(ids: Sequence[str], seed: str, played: Iterable[str]) -> list[str]:
    seen = set(played)
    rotated = rotation(ids, seed)
    return [i for i in rotated if i not in seen] + [i for i in rotated if i in seen]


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


def author_of(run: ActivityRun) -> uuid.UUID:
    return uuid.UUID(str(run.content["author"]))


def movie_rounds(run: ActivityRun) -> list[list[str]]:
    return [list(options) for options in run.content.get("rounds", [])]


def round_keys(run: ActivityRun, viewer: uuid.UUID) -> list[str]:
    """The rounds ``viewer`` answers in this run, in order."""
    kind = run.kind
    if kind in SEALED_ROUND_KINDS or kind is ActivityKind.GUESS_ME:
        return [str(q) for q in run.content["questions"]]
    if kind is ActivityKind.TWO_TRUTHS:
        return [STATEMENTS] if author_of(run) == viewer else [GUESS]
    if kind is ActivityKind.MOVIE_PICK:
        return [f"r{n}" for n in range(1, len(movie_rounds(run)) + 1)]
    if kind is ActivityKind.STONE_PAPER_SCISSORS:
        # Lists every possible round; the playable one comes from sps.keys.
        return [f"r{n}" for n in range(1, CONTENT.sps_max_rounds + 1)]
    return [SINGLE_ROUND[kind]]


def answered(answers: Answers, member: uuid.UUID, key: str) -> bool:
    return (member, key) in answers


def round_revealed(answers: Answers, members: Sequence[uuid.UUID], key: str) -> bool:
    return all(answered(answers, member, key) for member in members)


def side_of(user_id: uuid.UUID, viewer: uuid.UUID) -> Side:
    return "me" if user_id == viewer else "them"
