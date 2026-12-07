"""The classic activities: what a new run holds and how an answer is checked for
this-or-that, would-you-rather, guess-me, two-truths, our-questions, campus-memory,
first-hangout, campus-bingo, song-swap and movie-pick."""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.db.enums import ActivityKind, SelectionCategory
from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT, HANGOUT_CATEGORIES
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
from app.modules.activities.rules.common import (
    CHOICE_KINDS,
    GUESS,
    STATEMENTS,
    WRITTEN_KINDS,
    Answers,
    Rand,
    answer_invalid,
    author_of,
    clean_text,
    movie_rounds,
    not_ready,
    not_your_part,
    rotation,
    round_keys,
    stable_hash,
    unique,
    unplayed_first,
)
from app.modules.activities.schemas import (
    Answer,
    BingoAnswer,
    ChoiceAnswer,
    GuessAnswer,
    HangoutAnswer,
    HaveAnswer,
    MovieAnswer,
    PointAnswer,
    StatementsAnswer,
    TextAnswer,
    TrackAnswer,
)
from app.modules.profiles import catalog


@dataclass(frozen=True, slots=True)
class ProfileAnswers:
    """One member's profile answers Guess Me can ask about, in their own order."""

    selections: Mapping[SelectionCategory, Sequence[str]]
    intent: str | None

    def values(self, field: SelectionCategory | None) -> list[str]:
        if field is None:
            return [self.intent] if self.intent else []
        return list(self.selections.get(field, ()))


def _pool(field: SelectionCategory | None) -> tuple[str, ...]:
    if field is None:
        return tuple(catalog.INTENT_LABELS.values())
    return catalog.SELECTIONS[field][0]


def guess_me_content(
    duo_id: uuid.UUID,
    played: Iterable[str],
    profiles: Mapping[uuid.UUID, ProfileAnswers],
) -> dict[str, Any]:
    """Questions both members can be asked about, and each guesser's options (about
    the other): the other's real answer among ones they didn't pick. Which option
    is right is kept here, and shown to a guesser only after they guess."""
    members = list(profiles)
    questions = {q.id: q for q in CONTENT.guess_me_questions}
    order = unplayed_first(list(questions), f"gm:{duo_id}", played)
    chosen = [
        qid
        for qid in order
        if all(profiles[member].values(questions[qid].field) for member in members)
    ][: CONTENT.guess_me_rounds]
    prompts: dict[str, list[dict[str, Any]]] = {}
    for guesser in members:
        target = next(member for member in members if member != guesser)
        rows: list[dict[str, Any]] = []
        for qid in chosen:
            field = questions[qid].field
            theirs = profiles[target].values(field)
            actual = theirs[0]
            wrong = [
                value
                for value in rotation(_pool(field), f"gm:{duo_id}:{qid}:{target}")
                if value not in theirs
            ][: CONTENT.guess_me_options - 1]
            slot = stable_hash(f"gm-slot:{duo_id}:{qid}:{target}") % (len(wrong) + 1)
            rows.append(
                {"question": qid, "options": [*wrong[:slot], actual, *wrong[slot:]], "answer": slot}
            )
        prompts[str(guesser)] = rows
    return {"questions": chosen, "prompts": prompts}


def movie_options(duo_id: uuid.UUID, round_no: int, exclude: Iterable[str]) -> list[str]:
    excluded = set(exclude)
    pool = [movie for movie in CONTENT.movie_ids if movie not in excluded]
    source = pool if len(pool) >= CONTENT.movie_options else list(CONTENT.movie_ids)
    return rotation(source, f"mp:{duo_id}:{round_no}")[: CONTENT.movie_options]


def picked_movies(answers: Answers) -> list[str]:
    return [str(answer["movieId"]) for answer in answers.values() if "movieId" in answer]


def clean_answer(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    rand: Rand = secrets.randbelow,
    now: datetime,
) -> dict[str, Any]:
    """The answer as it's stored, or a problem saying why it doesn't fit. ``rand`` and
    ``now`` are for the games that draw or time something; the classic kinds ignore both."""
    kind = run.kind
    if kind is ActivityKind.TRUTH_OR_DARE:
        return truth.clean(run, viewer, round_key, answer, answers)
    if kind is ActivityKind.EGG_RACE:
        return race.clean(run, viewer, round_key, answer, answers)
    if kind is ActivityKind.SWIM_TEAM:
        return swim.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.TIC_TAC_TOE:
        return ttt.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.CHESS:
        return chess.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.LUDO:
        return ludo.clean(run, viewer, round_key, answer, answers)
    if kind is ActivityKind.QUIZ_BATTLE:
        return quiz.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.WORD_BATTLE:
        return word.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.DOTS_AND_BOXES:
        return dots.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.DROP_FOUR:
        return drop_four.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.PETALS:
        return petals.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.ROUGH_SKETCH:
        return sketch.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.STONE_PAPER_SCISSORS:
        return sps.clean(run, viewer, round_key, answer, answers)
    if kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        return npat.clean(run, viewer, round_key, answer, answers, now=now)
    if kind is ActivityKind.BOOK_CRICKET:
        return cricket.clean(run, viewer, round_key, answer, answers, rand=rand)
    if round_key not in round_keys(run, viewer):
        if kind is ActivityKind.TWO_TRUTHS and round_key in (STATEMENTS, GUESS):
            raise not_your_part()
        raise answer_invalid("roundKey", "unknown")

    if kind in CHOICE_KINDS and isinstance(answer, ChoiceAnswer):
        return {"choice": answer.choice}

    if kind in (
        ActivityKind.WHO_MORE_LIKELY,
        ActivityKind.WHO_MORE_LIKELY_AFTER_DARK,
    ) and isinstance(answer, PointAnswer):
        return {"at": str(viewer if answer.at == "me" else _partner_of(run, viewer))}

    if kind in (
        ActivityKind.NEVER_HAVE_I_EVER,
        ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK,
    ) and isinstance(answer, HaveAnswer):
        return {"have": answer.have}

    if kind is ActivityKind.GUESS_ME and isinstance(answer, GuessAnswer):
        prompt = _prompt(run, viewer, round_key)
        if answer.guess >= len(prompt["options"]):
            raise answer_invalid("guess")
        return {"guess": answer.guess}

    if kind is ActivityKind.TWO_TRUTHS:
        if round_key == STATEMENTS and isinstance(answer, StatementsAnswer):
            if len(answer.statements) != CONTENT.two_truths_statements:
                raise answer_invalid("statements", "count")
            statements = [
                clean_text(
                    raw,
                    minimum=CONTENT.statement_min,
                    maximum=CONTENT.statement_max,
                    field="statements",
                    lines=False,
                )
                for raw in answer.statements
            ]
            if len({s.casefold() for s in statements}) != len(statements):
                raise answer_invalid("statements", "repeated")
            if answer.lie_index >= len(statements):
                raise answer_invalid("lieIndex")
            return {"statements": statements, "lieIndex": answer.lie_index}
        if round_key == GUESS and isinstance(answer, GuessAnswer):
            if (author_of(run), STATEMENTS) not in answers:
                raise not_ready()
            if answer.guess >= CONTENT.two_truths_statements:
                raise answer_invalid("guess")
            return {"guess": answer.guess}

    if kind in WRITTEN_KINDS and isinstance(answer, TextAnswer):
        text = clean_text(
            answer.text,
            minimum=CONTENT.answer_min,
            maximum=CONTENT.answer_max,
            field="text",
            lines=True,
        )
        return {"text": text}

    if kind is ActivityKind.FIRST_HANGOUT and isinstance(answer, HangoutAnswer):
        picks: dict[str, list[str]] = {}
        for category in HANGOUT_CATEGORIES:
            chosen: list[str] = getattr(answer, category)
            if not 1 <= len(chosen) <= CONTENT.hangout_max_picks:
                raise answer_invalid(category, "count")
            picks[category] = unique(chosen, CONTENT.hangout_options[category], category)
        return picks

    if kind is ActivityKind.CAMPUS_BINGO and isinstance(answer, BingoAnswer):
        if not answer.marks:
            raise answer_invalid("marks", "empty")
        return {"marks": unique(answer.marks, CONTENT.bingo_items, "marks")}

    if kind is ActivityKind.SONG_SWAP and isinstance(answer, TrackAnswer):
        if answer.track_id not in CONTENT.track_ids:
            raise answer_invalid("trackId")
        return {"trackId": answer.track_id}

    if kind is ActivityKind.MOVIE_PICK and isinstance(answer, MovieAnswer):
        options = movie_rounds(run)[int(round_key[1:]) - 1]
        if answer.movie_id not in options:
            raise answer_invalid("movieId")
        return {"movieId": answer.movie_id}

    raise answer_invalid("answer", "wrong_type")


def _prompt(run: ActivityRun, guesser: uuid.UUID, question: str) -> dict[str, Any]:
    rows: list[dict[str, Any]] = run.content["prompts"][str(guesser)]
    return next(row for row in rows if row["question"] == question)


def _partner_of(run: ActivityRun, viewer: uuid.UUID) -> uuid.UUID:
    low, high = (uuid.UUID(str(member)) for member in run.content["members"])
    return high if viewer == low else low
