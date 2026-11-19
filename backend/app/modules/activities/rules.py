"""The rules of each activity, as pure functions: what a new run contains, what an
answer may be, what each member may see, and when a run is ready or done.

The one rule every activity shares: a member never sees the other's answer
before that answer is revealed. ``view`` is the only place a run becomes a DTO,
and it adds the other member's answer only where ``_revealed`` says so.

Kinds and their rounds (``round_key``):

- ``this_or_that``, ``would_you_rather``: a round per question id; a round
  reveals as soon as both have picked; the run completes after the last.
- ``guess_me``: a round per question id; each member guesses the other's real
  profile answer and sees it right after guessing; completes when both finish.
- ``two_truths``: the author writes ``statements`` (and which isn't true); the
  other sends a ``guess``, which completes the run.
- ``our_questions``, ``campus_memory`` (``answer``), ``first_hangout``
  (``picks``), ``campus_bingo`` (``marks``), ``song_swap`` (``pick``): one
  answer each; *ready* when both are in; a reveal (AC3) completes the run.
- ``movie_pick``: rounds ``r1``, ``r2``…; each reveals once both have picked;
  the run completes when a member settles on a film.
"""

from __future__ import annotations

import hashlib
import unicodedata
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final, Literal, TypeVar

from app.core.errors import AppError, conflict, too_early, unprocessable
from app.core.text import strip_invisible
from app.db.enums import ActivityKind, ActivityRunStatus, SelectionCategory
from app.db.models import ActivityRun, DuoMoment
from app.modules.activities.content import CONTENT, HANGOUT_CATEGORIES
from app.modules.activities.schemas import (
    Answer,
    BingoAnswer,
    BingoRunOut,
    ChoiceAnswer,
    ChoiceRoundOut,
    ChoiceRunOut,
    GuessAnswer,
    GuessMePromptOut,
    GuessMeRoundOut,
    GuessMeRunOut,
    HangoutAnswer,
    HangoutPicksOut,
    HangoutRunOut,
    MomentOut,
    MovieAnswer,
    MoviePickRunOut,
    MovieRoundOut,
    RunOut,
    SealedChoiceOut,
    Side,
    SongSwapRunOut,
    StatementsAnswer,
    TextAnswer,
    TrackAnswer,
    TwoTruthsRunOut,
    ViewerStatus,
    WrittenRunOut,
)
from app.modules.profiles import catalog

T = TypeVar("T")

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


def _hash(seed: str) -> int:
    return int.from_bytes(hashlib.sha256(seed.encode()).digest()[:4], "big")


def rotation(items: Sequence[T], seed: str) -> list[T]:
    """``items`` from a stable per-Duo starting point (the same seed, the same order)."""
    if not items:
        return []
    start = _hash(seed) % len(items)
    return [*items[start:], *items[:start]]


def unplayed_first(ids: Sequence[str], seed: str, played: Iterable[str]) -> list[str]:
    seen = set(played)
    rotated = rotation(ids, seed)
    return [i for i in rotated if i not in seen] + [i for i in rotated if i in seen]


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
            slot = _hash(f"gm-slot:{duo_id}:{qid}:{target}") % (len(wrong) + 1)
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


def _unique(values: Sequence[str], allowed: Sequence[str], field: str) -> list[str]:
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
    if kind in CHOICE_KINDS or kind is ActivityKind.GUESS_ME:
        return [str(q) for q in run.content["questions"]]
    if kind is ActivityKind.TWO_TRUTHS:
        return [STATEMENTS] if author_of(run) == viewer else [GUESS]
    if kind is ActivityKind.MOVIE_PICK:
        return [f"r{n}" for n in range(1, len(movie_rounds(run)) + 1)]
    return [SINGLE_ROUND[kind]]


def clean_answer(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers
) -> dict[str, Any]:
    """The answer as it's stored, or a problem saying why it doesn't fit."""
    kind = run.kind
    if round_key not in round_keys(run, viewer):
        if kind is ActivityKind.TWO_TRUTHS and round_key in (STATEMENTS, GUESS):
            raise not_your_part()
        raise answer_invalid("roundKey", "unknown")

    if kind in CHOICE_KINDS and isinstance(answer, ChoiceAnswer):
        return {"choice": answer.choice}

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
            picks[category] = _unique(chosen, CONTENT.hangout_options[category], category)
        return picks

    if kind is ActivityKind.CAMPUS_BINGO and isinstance(answer, BingoAnswer):
        if not answer.marks:
            raise answer_invalid("marks", "empty")
        return {"marks": _unique(answer.marks, CONTENT.bingo_items, "marks")}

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


# --- what each member sees ---------------------------------------------------------------------


def _answered(answers: Answers, member: uuid.UUID, key: str) -> bool:
    return (member, key) in answers


def complete(run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers) -> bool:
    """Every round answered by everyone it's for (activities that end on answers)."""
    if run.kind in CHOICE_KINDS or run.kind is ActivityKind.GUESS_ME:
        return all(
            _answered(answers, member, key) for member in members for key in round_keys(run, member)
        )
    if run.kind is ActivityKind.TWO_TRUTHS:
        guesser = next(member for member in members if member != author_of(run))
        return _answered(answers, guesser, GUESS)
    return False


def all_in(run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers) -> bool:
    """Both have answered an activity revealed together (it's ready)."""
    key = SINGLE_ROUND.get(run.kind)
    return key is not None and all(_answered(answers, member, key) for member in members)


def round_revealed(answers: Answers, members: Sequence[uuid.UUID], key: str) -> bool:
    return all(_answered(answers, member, key) for member in members)


def _status(
    run: ActivityRun, viewer: uuid.UUID, partner: uuid.UUID, answers: Answers
) -> ViewerStatus:
    if run.status is ActivityRunStatus.COMPLETED:
        return "completed"
    if run.status is ActivityRunStatus.READY:
        return "readyToReveal"
    if run.kind is ActivityKind.MOVIE_PICK:
        latest = f"r{len(movie_rounds(run))}"
        mine = _answered(answers, viewer, latest)
        return (
            "waitingForPartner"
            if mine and not _answered(answers, partner, latest)
            else ("inProgress")
        )
    if run.kind is ActivityKind.TWO_TRUTHS:
        written = _answered(answers, author_of(run), STATEMENTS)
        if author_of(run) == viewer:
            return "waitingForPartner" if written else "inProgress"
        return "inProgress" if written else "waitingForPartner"
    if run.kind in CHOICE_KINDS:
        # Rounds go one at a time: a pick the other hasn't matched yet is a wait.
        sealed = any(
            _answered(answers, viewer, key) and not _answered(answers, partner, key)
            for key in round_keys(run, viewer)
        )
        return "waitingForPartner" if sealed else "inProgress"
    left = [key for key in round_keys(run, viewer) if not _answered(answers, viewer, key)]
    return "inProgress" if left else "waitingForPartner"


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    moment: DuoMoment | None,
) -> RunOut:
    """The run as ``viewer`` sees it: their own answers, and the other's only once
    revealed."""
    base: dict[str, Any] = {
        "id": run.id,
        "status": _status(run, viewer, partner, answers),
        "started_by": _side(run.started_by_id, viewer),
        "started_at": run.created_at,
        "updated_at": run.updated_at,
        "completed_at": run.completed_at,
        "version": run.version,
        "moment": (
            MomentOut(id=moment.id, kind=moment.kind, created_at=moment.created_at)
            if moment
            else None
        ),
    }
    members = (viewer, partner)
    done = run.status is ActivityRunStatus.COMPLETED
    mine = {key: value for (member, key), value in answers.items() if member == viewer}
    theirs = {key: value for (member, key), value in answers.items() if member == partner}

    if run.kind in CHOICE_KINDS:
        keys = round_keys(run, viewer)
        return ChoiceRunOut(
            **base,
            kind=CHOICE_KIND[run.kind],
            question_ids=keys,
            rounds=[
                ChoiceRoundOut(
                    question_id=key, mine=mine[key]["choice"], theirs=theirs[key]["choice"]
                )
                for key in keys
                if round_revealed(answers, members, key)
            ],
            sealed=[
                SealedChoiceOut(question_id=key, mine=mine[key]["choice"])
                for key in keys
                if key in mine and key not in theirs
            ],
            partner_answered=[key for key in keys if key in theirs and key not in mine],
        )

    if run.kind is ActivityKind.GUESS_ME:
        keys = round_keys(run, viewer)
        prompts = {row["question"]: row for row in run.content["prompts"][str(viewer)]}
        return GuessMeRunOut(
            **base,
            kind="guess_me",
            question_ids=keys,
            prompts=[
                GuessMePromptOut(question_id=key, options=prompts[key]["options"]) for key in keys
            ],
            # A guess reveals the answer to the guesser: the other's own profile answer.
            rounds=[
                GuessMeRoundOut(
                    question_id=key,
                    options=prompts[key]["options"],
                    guess=mine[key]["guess"],
                    answer=prompts[key]["answer"],
                )
                for key in keys
                if key in mine
            ],
            partner_answered=[key for key in keys if key in theirs],
        )

    if run.kind is ActivityKind.TWO_TRUTHS:
        author = author_of(run)
        written = answers.get((author, STATEMENTS))
        guesser = partner if author == viewer else viewer
        guess = answers.get((guesser, GUESS))
        # The author knows their lie; the guesser learns it by guessing (which ends the run).
        shows_lie = written is not None and (author == viewer or guess is not None)
        return TwoTruthsRunOut(
            **base,
            kind="two_truths",
            author=_side(author, viewer),
            statements=list(written["statements"]) if written else None,
            lie_index=int(written["lieIndex"]) if written and shows_lie else None,
            guess=int(guess["guess"]) if guess and (guesser == viewer or done) else None,
        )

    if run.kind is ActivityKind.MOVIE_PICK:
        outcome = run.outcome or {}
        rounds = []
        for n, options in enumerate(movie_rounds(run), start=1):
            key = f"r{n}"
            both = round_revealed(answers, members, key)
            rounds.append(
                MovieRoundOut(
                    option_ids=options,
                    mine=mine[key]["movieId"] if key in mine else None,
                    theirs=theirs[key]["movieId"] if both else None,
                    partner_picked=key in theirs,
                )
            )
        return MoviePickRunOut(
            **base,
            kind="movie_pick",
            rounds=rounds,
            chosen_id=outcome.get("movieId"),
            together=outcome.get("together"),
        )

    key = SINGLE_ROUND[run.kind]
    own = mine.get(key)
    other = theirs.get(key) if done else None
    answered = key in theirs
    if run.kind in WRITTEN_KINDS:
        return WrittenRunOut(
            **base,
            kind=WRITTEN_KIND[run.kind],
            question_id=str(run.content["question"]),
            mine=own["text"] if own else None,
            theirs=other["text"] if other else None,
            partner_answered=answered,
        )
    if run.kind is ActivityKind.FIRST_HANGOUT:
        return HangoutRunOut(
            **base,
            kind="first_hangout",
            mine=HangoutPicksOut(**own) if own else None,
            theirs=HangoutPicksOut(**other) if other else None,
            partner_answered=answered,
            saved=run.saved_at is not None,
        )
    if run.kind is ActivityKind.CAMPUS_BINGO:
        return BingoRunOut(
            **base,
            kind="campus_bingo",
            mine=list(own["marks"]) if own else None,
            theirs=list(other["marks"]) if other else None,
            partner_answered=answered,
        )
    return SongSwapRunOut(
        **base,
        kind="song_swap",
        mine=own["trackId"] if own else None,
        theirs=other["trackId"] if other else None,
        partner_answered=answered,
    )


def _side(user_id: uuid.UUID, viewer: uuid.UUID) -> Side:
    return "me" if user_id == viewer else "them"


def keeps_moment(
    run: ActivityRun, members: Sequence[uuid.UUID], answers: Answers, first: bool
) -> bool:
    """Choice games keep a moment only if something matched, or it's the first of
    its kind (BR-45); every other finished activity keeps one (BR-44)."""
    if run.kind not in CHOICE_KINDS:
        return True
    a, b = members
    return first or any(
        answers[(a, key)]["choice"] == answers[(b, key)]["choice"] for key in round_keys(run, a)
    )
