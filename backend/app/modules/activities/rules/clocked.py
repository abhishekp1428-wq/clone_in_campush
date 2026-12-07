"""Rounds played on your own clock (Quiz Battle, Word Battle), as Name Place Animal
Thing plays them: a member opens round ``n`` (key ``r<n>-open``, which stores when, and
only then shows them what the round is), then answers it (key ``r<n>``). A round is
revealed once both have answered. Rounds are opened in order, each after the last is
answered, so playing live you race the same clock, and playing apart you each get it
in full whenever you're there."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from app.modules.activities.rules.common import Answers, answer_invalid, answered
from app.modules.activities.schemas import Answer, OpenAnswer


def open_key(n: int) -> str:
    return f"r{n}-open"


def round_key(n: int) -> str:
    return f"r{n}"


def members_of(content: dict[str, Any]) -> tuple[uuid.UUID, uuid.UUID]:
    low, high = (uuid.UUID(str(member)) for member in content["members"])
    return low, high


def parse(key: str, rounds: int) -> tuple[int, bool]:
    """Round number and whether the key opens it; anything else is refused."""
    body, opening = (key[:-5], True) if key.endswith("-open") else (key, False)
    if not body.startswith("r") or not body[1:].isdigit():
        raise answer_invalid("roundKey", "unknown")
    n = int(body[1:])
    if str(n) != body[1:] or not 1 <= n <= rounds:
        raise answer_invalid("roundKey", "unknown")
    return n, opening


def clean_open(
    viewer: uuid.UUID, n: int, answer: Answer, answers: Answers, now: datetime
) -> dict[str, Any]:
    """Opening round ``n``: allowed once the round before it is answered."""
    if not isinstance(answer, OpenAnswer):
        raise answer_invalid("answer", "wrong_type")
    stored = answers.get((viewer, open_key(n)))
    if stored is not None:  # a retried command: what was stored stands
        return dict(stored)
    if n > 1 and not answered(answers, viewer, round_key(n - 1)):
        raise answer_invalid("roundKey", "order")
    return {"openedAt": now.isoformat()}


def opened_at(member: uuid.UUID, n: int, answers: Answers) -> datetime:
    return datetime.fromisoformat(str(answers[(member, open_key(n))]["openedAt"]))


def require_open(viewer: uuid.UUID, n: int, answers: Answers) -> None:
    if not answered(answers, viewer, open_key(n)):
        raise answer_invalid("roundKey", "not_open")


def late(viewer: uuid.UUID, n: int, answers: Answers, now: datetime, allowed: timedelta) -> bool:
    return now - opened_at(viewer, n, answers) > allowed


def revealed(members: Sequence[uuid.UUID], answers: Answers, rounds: int) -> list[int]:
    a, b = members
    return [
        n
        for n in range(1, rounds + 1)
        if answered(answers, a, round_key(n)) and answered(answers, b, round_key(n))
    ]


def answered_rounds(member: uuid.UUID, answers: Answers, rounds: int) -> list[int]:
    return [n for n in range(1, rounds + 1) if answered(answers, member, round_key(n))]


def open_round(member: uuid.UUID, answers: Answers, rounds: int) -> int | None:
    """The round ``member`` has opened and not yet answered, if any."""
    for n in range(1, rounds + 1):
        if answered(answers, member, open_key(n)) and not answered(answers, member, round_key(n)):
            return n
    return None


def has_work(member: uuid.UUID, answers: Answers, rounds: int) -> bool:
    return len(answered_rounds(member, answers, rounds)) < rounds


def finished(members: Sequence[uuid.UUID], answers: Answers, rounds: int) -> bool:
    return len(revealed(members, answers, rounds)) >= rounds


def sealed_and_waiting(
    viewer: uuid.UUID, partner: uuid.UUID, answers: Answers, rounds: int
) -> tuple[list[int], list[int]]:
    """Rounds the viewer answered that the other hasn't, and the other way round."""
    mine = set(answered_rounds(viewer, answers, rounds))
    theirs = set(answered_rounds(partner, answers, rounds))
    return sorted(mine - theirs), sorted(theirs - mine)
