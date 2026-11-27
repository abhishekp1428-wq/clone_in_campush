"""Petals: choose one of three server words, then guess its letters."""

from __future__ import annotations

import string
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.content import CONTENT, PRIVATE
from app.modules.activities.rules.common import (
    Answers,
    Rand,
    answer_invalid,
    not_ready,
    not_your_part,
    side_of,
)
from app.modules.activities.schemas import (
    Answer,
    LetterAnswer,
    PetalsGuessOut,
    PetalsOfferOut,
    PetalsRunOut,
    WordPickAnswer,
)
from app.modules.duos.lifecycle import partner_of

WORD_KEY: Final = "word"


def guess_key(n: int) -> str:
    return f"g{n}"


@dataclass(frozen=True, slots=True)
class PetalsState:
    pattern: list[str | None]
    wrong: int
    found: bool
    finished: bool


def state_of(word: str, guessed: Sequence[str]) -> PetalsState:
    found_letters = set(guessed)
    word_letters = set(word)
    pattern = [letter if letter in found_letters else None for letter in word]
    wrong = len({letter for letter in guessed if letter not in word_letters})
    found = word_letters <= found_letters
    return PetalsState(
        pattern=pattern,
        wrong=wrong,
        found=found,
        finished=found or wrong >= CONTENT.petals_wrong,
    )


def roles_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]:
    return uuid.UUID(str(run.content["setter"])), uuid.UUID(str(run.content["guesser"]))


def picked_word(run: ActivityRun, answers: Answers) -> str | None:
    setter, _ = roles_of(run)
    pick = answers.get((setter, WORD_KEY))
    if pick is None:
        return None
    return str(pick["word"])


def guesses_of(run: ActivityRun, answers: Answers) -> list[str]:
    _, guesser = roles_of(run)
    guesses: list[str] = []
    for number in range(1, len(string.ascii_uppercase) + 1):
        answer = answers.get((guesser, guess_key(number)))
        if answer is None:
            break
        guesses.append(str(answer["letter"]))
    return guesses


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]], *, rand: Rand
) -> dict[str, Any]:
    other = partner_of(match, viewer)
    seen = {offer["word"] for previous in earlier for offer in previous.get("offers", [])}
    pool = [word for word in PRIVATE.petals_words if word.word not in seen]
    if len(pool) < CONTENT.petals_offers:
        pool = list(PRIVATE.petals_words)

    offers: list[dict[str, str]] = []
    for _ in range(CONTENT.petals_offers):
        word = pool.pop(rand(len(pool)))
        offers.append({"word": word.word, "hint": word.hint})
    return {"setter": str(viewer), "guesser": str(other), "offers": offers}


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    setter, guesser = roles_of(run)
    if viewer not in (setter, guesser):
        raise not_your_part()
    if not isinstance(answer, (WordPickAnswer, LetterAnswer)):
        raise answer_invalid("answer", "wrong_type")

    stored = answers.get((viewer, round_key))
    if stored is not None:
        if isinstance(answer, WordPickAnswer):
            return {"word": run.content["offers"][answer.choice]["word"]}
        return {"letter": answer.letter}

    if (isinstance(answer, WordPickAnswer) and viewer != setter) or (
        isinstance(answer, LetterAnswer) and viewer != guesser
    ):
        raise not_your_part()

    if isinstance(answer, WordPickAnswer):
        if round_key != WORD_KEY:
            raise answer_invalid("roundKey", "unknown")
        return {"word": run.content["offers"][answer.choice]["word"]}

    if (setter, WORD_KEY) not in answers:
        raise not_ready()
    if round_key != guess_key(len(guesses_of(run, answers)) + 1):
        raise answer_invalid("roundKey", "unknown")
    if answer.letter in guesses_of(run, answers):
        raise answer_invalid("letter", "repeated")
    return {"letter": answer.letter}


def finished(run: ActivityRun, answers: Answers) -> bool:
    word = picked_word(run, answers)
    return word is not None and state_of(word, guesses_of(run, answers)).finished


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    if run.status is ActivityRunStatus.COMPLETED or finished(run, answers):
        return None
    setter, guesser = roles_of(run)
    return guesser if picked_word(run, answers) is not None else setter


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    word = picked_word(run, answers)
    assert word is not None
    state = state_of(word, guesses_of(run, answers))
    setter, guesser = roles_of(run)
    return {
        "winner": str(guesser if state.found else setter),
        "found": state.found,
        "wrong": state.wrong,
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> PetalsRunOut:
    setter, guesser = roles_of(run)
    word = picked_word(run, answers)
    letters = guesses_of(run, answers)
    state = state_of(word, letters) if word is not None else None
    ended = bool(base["ended"])
    completed = run.status is ActivityRunStatus.COMPLETED
    offers = None
    if viewer == setter and not completed and word is None:
        offers = [PetalsOfferOut(**offer) for offer in run.content["offers"]]

    hint = None
    if word is not None:
        hint = next(
            (str(offer["hint"]) for offer in run.content["offers"] if offer["word"] == word),
            None,
        )
    shown_word = word if word is not None and (viewer == setter or completed) else None
    winner = None
    if completed and not ended and state is not None:
        winner = side_of(guesser if state.found else setter, viewer)

    current = mover(run, answers) if not completed else None
    return PetalsRunOut(
        **base,
        kind="petals",
        setter=side_of(setter, viewer),
        offers=offers,
        word=shown_word,
        hint=hint,
        pattern=state.pattern if state is not None else None,
        guesses=[
            PetalsGuessOut(letter=value, hit=word is not None and value in word)
            for value in letters
        ],
        wrong=state.wrong if state is not None else 0,
        turn=side_of(current, viewer) if current is not None else None,
        winner=winner,
    )
