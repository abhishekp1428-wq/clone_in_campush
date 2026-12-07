"""What a finished run settled on, kept in ``run.outcome``. Only the games that
decide something have one; the rest return None."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.rules import (
    chess,
    cricket,
    dots,
    drop_four,
    ludo,
    npat,
    petals,
    quiz,
    race,
    sketch,
    sps,
    swim,
    truth,
    ttt,
    word,
)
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
    if run.kind is ActivityKind.TRUTH_OR_DARE:
        return truth.outcome(run, answers)
    if run.kind is ActivityKind.EGG_RACE:
        return race.outcome(run, answers)
    if run.kind is ActivityKind.SWIM_TEAM:
        return swim.outcome(run, answers)
    if run.kind is ActivityKind.TIC_TAC_TOE:
        return ttt.outcome(run, answers)
    if run.kind is ActivityKind.CHESS:
        return chess.outcome(run, answers)
    if run.kind is ActivityKind.LUDO:
        return ludo.outcome(run, answers)
    if run.kind is ActivityKind.QUIZ_BATTLE:
        return quiz.outcome(run, answers)
    if run.kind is ActivityKind.WORD_BATTLE:
        return word.outcome(run, answers)
    if run.kind is ActivityKind.DOTS_AND_BOXES:
        return dots.outcome(run, answers)
    if run.kind is ActivityKind.DROP_FOUR:
        return drop_four.outcome(run, answers)
    if run.kind is ActivityKind.PETALS:
        return petals.outcome(run, answers)
    if run.kind is ActivityKind.ROUGH_SKETCH:
        return sketch.outcome(run, answers)
    return None
