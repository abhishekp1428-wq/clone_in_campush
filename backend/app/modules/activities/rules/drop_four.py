"""Drop Four rules. Filled by W2-06."""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any

from app.db.models import ActivityRun, Match
from app.modules.activities.rules.common import Answers
from app.modules.activities.schemas import Answer, DropFourRunOut


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    raise NotImplementedError


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    raise NotImplementedError


def finished(run: ActivityRun, answers: Answers) -> bool:
    raise NotImplementedError


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    raise NotImplementedError


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    raise NotImplementedError


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> DropFourRunOut:
    raise NotImplementedError
