"""When a run is ready, done or waiting, and whether it keeps a moment."""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun
from app.modules.activities.rules import (
    chess,
    clocked,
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
from app.modules.activities.rules.common import (
    CHOICE_KINDS,
    GUESS,
    SEALED_ROUND_KINDS,
    SINGLE_ROUND,
    STATEMENTS,
    Answers,
    answered,
    author_of,
    movie_rounds,
    round_keys,
)
from app.modules.activities.schemas import ViewerStatus


def complete(run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers) -> bool:
    """Every round answered by everyone it's for (activities that end on answers)."""
    if run.kind in SEALED_ROUND_KINDS or run.kind is ActivityKind.GUESS_ME:
        return all(
            answered(answers, member, key) for member in members for key in round_keys(run, member)
        )
    if run.kind is ActivityKind.STONE_PAPER_SCISSORS:
        return sps.finished(members, answers)
    if run.kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        return npat.finished(members, answers)
    if run.kind is ActivityKind.BOOK_CRICKET:
        return cricket.finished(run, answers)
    if run.kind is ActivityKind.TRUTH_OR_DARE:
        return truth.finished(run, answers)
    if run.kind is ActivityKind.EGG_RACE:
        return race.finished(run, answers)
    if run.kind is ActivityKind.SWIM_TEAM:
        return swim.finished(run, answers)
    if run.kind is ActivityKind.TIC_TAC_TOE:
        return ttt.finished(run, answers)
    if run.kind is ActivityKind.CHESS:
        return chess.finished(run, answers)
    if run.kind is ActivityKind.LUDO:
        return ludo.finished(run, answers)
    if run.kind is ActivityKind.QUIZ_BATTLE:
        return quiz.finished(run, answers)
    if run.kind is ActivityKind.WORD_BATTLE:
        return word.finished(run, answers)
    if run.kind is ActivityKind.DOTS_AND_BOXES:
        return dots.finished(run, answers)
    if run.kind is ActivityKind.DROP_FOUR:
        return drop_four.finished(run, answers)
    if run.kind is ActivityKind.PETALS:
        return petals.finished(run, answers)
    if run.kind is ActivityKind.ROUGH_SKETCH:
        return sketch.finished(run, answers)
    if run.kind is ActivityKind.TWO_TRUTHS:
        guesser = next(member for member in members if member != author_of(run))
        return answered(answers, guesser, GUESS)
    return False


def all_in(run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers) -> bool:
    """Both have answered an activity revealed together (it's ready)."""
    key = SINGLE_ROUND.get(run.kind)
    return key is not None and all(answered(answers, member, key) for member in members)


def status_of(
    run: ActivityRun, viewer: uuid.UUID, partner: uuid.UUID, answers: Answers
) -> ViewerStatus:
    if run.status is ActivityRunStatus.COMPLETED:
        return "completed"
    if run.status is ActivityRunStatus.READY:
        return "readyToReveal"
    if run.kind is ActivityKind.MOVIE_PICK:
        latest = f"r{len(movie_rounds(run))}"
        mine = answered(answers, viewer, latest)
        return (
            "waitingForPartner"
            if mine and not answered(answers, partner, latest)
            else ("inProgress")
        )
    if run.kind is ActivityKind.STONE_PAPER_SCISSORS:
        members = sps.members_of(run)
        latest = sps.keys(members, answers)[-1]
        return (
            "waitingForPartner"
            if answered(answers, viewer, latest) and not answered(answers, partner, latest)
            else "inProgress"
        )
    if run.kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        return "inProgress" if npat.has_work(viewer, answers) else "waitingForPartner"
    if run.kind is ActivityKind.BOOK_CRICKET:
        return "inProgress" if cricket.batting(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.TRUTH_OR_DARE:
        return "inProgress" if truth.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.EGG_RACE:
        return "waitingForPartner" if answered(answers, viewer, race.ROUND) else "inProgress"
    if run.kind is ActivityKind.SWIM_TEAM:
        return "waitingForPartner" if answered(answers, viewer, swim.ROUND) else "inProgress"
    if run.kind is ActivityKind.TIC_TAC_TOE:
        return "inProgress" if ttt.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.CHESS:
        return "inProgress" if chess.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.LUDO:
        return "inProgress" if ludo.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.QUIZ_BATTLE:
        rounds = quiz.ROUNDS
        return "inProgress" if clocked.has_work(viewer, answers, rounds) else "waitingForPartner"
    if run.kind is ActivityKind.WORD_BATTLE:
        rounds = word.ROUNDS
        return "inProgress" if clocked.has_work(viewer, answers, rounds) else "waitingForPartner"
    if run.kind is ActivityKind.DOTS_AND_BOXES:
        return "inProgress" if dots.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.DROP_FOUR:
        return "inProgress" if drop_four.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.PETALS:
        return "inProgress" if petals.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.ROUGH_SKETCH:
        return "inProgress" if sketch.mover(run, answers) == viewer else "waitingForPartner"
    if run.kind is ActivityKind.TWO_TRUTHS:
        written = answered(answers, author_of(run), STATEMENTS)
        if author_of(run) == viewer:
            return "waitingForPartner" if written else "inProgress"
        return "inProgress" if written else "waitingForPartner"
    if run.kind in SEALED_ROUND_KINDS:
        # Rounds go one at a time: a pick the other hasn't matched yet is a wait.
        sealed = any(
            answered(answers, viewer, key) and not answered(answers, partner, key)
            for key in round_keys(run, viewer)
        )
        return "waitingForPartner" if sealed else "inProgress"
    left = [key for key in round_keys(run, viewer) if not answered(answers, viewer, key)]
    return "inProgress" if left else "waitingForPartner"


def keeps_moment(
    run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers, first: bool
) -> bool:
    """Choice games keep a moment only if something matched, or it's the first of
    its kind (BR-45); every other finished activity keeps one (BR-44), the
    two sealed games with no winner included."""
    if run.kind not in CHOICE_KINDS:
        return True
    a, b = members
    return first or any(
        answers[(a, key)]["choice"] == answers[(b, key)]["choice"] for key in round_keys(run, a)
    )
