"""What a finished run settled on, kept in ``run.outcome``. Only the games that
decide something have one; the rest return None."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.rules import cricket, npat, sps
from app.modules.activities.rules.common import Answers


def outcome_of(
    run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers
) -> dict[str, Any] | None:
    """The outcome to store as ``run`` completes, or None (the run keeps what it has)."""
    if run.kind is ActivityKind.STONE_PAPER_SCISSORS:
        return sps.outcome(members, answers)
    if run.kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        return npat.outcome(run, members, answers)
    if run.kind is ActivityKind.BOOK_CRICKET:
        return cricket.outcome(run, answers)
    return None
