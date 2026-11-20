"""Name Place Animal Thing: three rounds, each with a server-drawn letter. A member
opens round ``n`` (key ``r<n>-open``, which starts their clock and shows the letter),
then answers it (key ``r<n>``) with a name, place, animal and thing starting with it.
A round reveals when both have answered. An answer later than the time allowed plus
the grace is kept, but as four blanks marked ``late``."""

from __future__ import annotations

import unicodedata
import uuid
from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta
from typing import Any, Final

from app.core.text import strip_invisible
from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT
from app.modules.activities.rules.common import (
    Answers,
    answer_invalid,
    answered,
    not_your_part,
)
from app.modules.activities.schemas import Answer, NameAnswer, OpenAnswer

FIELDS: Final = ("name", "place", "animal", "thing")
SAME: Final = 5
UNIQUE: Final = 10


def members_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    low, high = (uuid.UUID(str(member)) for member in run.content["members"])
    return low, high


def letter_of(run: ActivityRun, n: int) -> str:
    return str(run.content["letters"][n - 1])


def open_key(n: int) -> str:
    return f"r{n}-open"


def round_key(n: int) -> str:
    return f"r{n}"


def fold(text: str) -> str:
    """Case- and accent-insensitive form of an answer, for comparing and for its first letter."""
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(c for c in decomposed if unicodedata.category(c) != "Mn").casefold().strip()


def score_round(
    letter: str, mine: Mapping[str, str], theirs: Mapping[str, str]
) -> tuple[dict[str, int], dict[str, int]]:
    """Points per field for each side. Blank or wrong first letter: 0; the same as the
    other's: 5; otherwise 10."""
    wanted = fold(letter)
    first: dict[str, int] = {}
    second: dict[str, int] = {}
    for field in FIELDS:
        a, b = fold(mine.get(field, "")), fold(theirs.get(field, ""))
        a_ok, b_ok = a[:1] == wanted and a != "", b[:1] == wanted and b != ""
        first[field] = 0 if not a_ok else (SAME if a == b else UNIQUE)
        second[field] = 0 if not b_ok else (SAME if a == b else UNIQUE)
    return first, second


def _fields(answer: Mapping[str, Any]) -> dict[str, str]:
    return {field: str(answer.get(field, "")) for field in FIELDS}


def revealed(members: Sequence[uuid.UUID], answers: Answers) -> list[int]:
    a, b = members
    return [
        n
        for n in range(1, CONTENT.name_rounds + 1)
        if answered(answers, a, round_key(n)) and answered(answers, b, round_key(n))
    ]


def scores_of(
    run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers
) -> dict[int, dict[uuid.UUID, dict[str, int]]]:
    """Per revealed round, each member's points per field."""
    a, b = members
    rows: dict[int, dict[uuid.UUID, dict[str, int]]] = {}
    for n in revealed(members, answers):
        key = round_key(n)
        first, second = score_round(
            letter_of(run, n), _fields(answers[(a, key)]), _fields(answers[(b, key)])
        )
        rows[n] = {a: first, b: second}
    return rows


def totals_of(
    run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers
) -> dict[uuid.UUID, int]:
    total = dict.fromkeys(members, 0)
    for row in scores_of(run, members, answers).values():
        for member, fields in row.items():
            total[member] += sum(fields.values())
    return total


def finished(members: Sequence[uuid.UUID], answers: Answers) -> bool:
    return len(revealed(members, answers)) >= CONTENT.name_rounds


def answered_rounds(member: uuid.UUID, answers: Answers) -> list[int]:
    return [n for n in range(1, CONTENT.name_rounds + 1) if answered(answers, member, round_key(n))]


def open_round(member: uuid.UUID, answers: Answers) -> int | None:
    """The round ``member`` has opened and not yet answered, if any."""
    for n in range(1, CONTENT.name_rounds + 1):
        if answered(answers, member, open_key(n)) and not answered(answers, member, round_key(n)):
            return n
    return None


def has_work(member: uuid.UUID, answers: Answers) -> bool:
    """Whether ``member`` still has a round to open or answer."""
    return len(answered_rounds(member, answers)) < CONTENT.name_rounds


def opened_at(member: uuid.UUID, n: int, answers: Answers) -> datetime:
    return datetime.fromisoformat(str(answers[(member, open_key(n))]["openedAt"]))


def _parse(key: str) -> tuple[int, bool]:
    body, opening = (key[:-5], True) if key.endswith("-open") else (key, False)
    if not body.startswith("r") or not body[1:].isdigit():
        raise answer_invalid("roundKey", "unknown")
    n = int(body[1:])
    if str(n) != body[1:] or not 1 <= n <= CONTENT.name_rounds:
        raise answer_invalid("roundKey", "unknown")
    return n, opening


def _text(raw: str, field: str) -> str:
    value = strip_invisible(unicodedata.normalize("NFC", raw)).strip()
    if len(value) > CONTENT.name_field_max:
        raise answer_invalid(field, "too_long")
    if any(unicodedata.category(c) == "Cc" for c in value):
        raise answer_invalid(field, "invalid")
    return value


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    if viewer not in members_of(run):
        raise not_your_part()
    n, opening = _parse(key)
    stored = answers.get((viewer, key))
    if opening:
        if not isinstance(answer, OpenAnswer):
            raise answer_invalid("answer", "wrong_type")
        if stored is not None:  # a retried command: what was stored stands
            return dict(stored)
        if n > 1 and not answered(answers, viewer, round_key(n - 1)):
            raise answer_invalid("roundKey", "order")
        return {"openedAt": now.isoformat()}

    if not isinstance(answer, NameAnswer):
        raise answer_invalid("answer", "wrong_type")
    if stored is None and not answered(answers, viewer, open_key(n)):
        raise answer_invalid("roundKey", "not_open")
    fields = {field: _text(getattr(answer, field), field) for field in FIELDS}
    if stored is not None:
        # A late answer keeps what was submitted, so a retry is still compared with it.
        if stored.get("late") and stored.get("submitted") == fields:
            return dict(stored)
        return {**fields, "late": False}
    allowed = timedelta(seconds=CONTENT.name_seconds + CONTENT.name_grace)
    if now - opened_at(viewer, n, answers) > allowed:
        return {**dict.fromkeys(FIELDS, ""), "late": True, "submitted": fields}
    return {**fields, "late": False}


def outcome(run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers) -> dict[str, Any]:
    total = totals_of(run, members, answers)
    a, b = members
    winner = None if total[a] == total[b] else (a if total[a] > total[b] else b)
    return {
        "winner": str(winner) if winner else None,
        "score": {str(member): points for member, points in total.items()},
    }
