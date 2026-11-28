"""The activity content package: which questions exist, and what an answer may be.

``content.json`` is the app's ``frontend/src/data/duoActivities.json``, byte for
byte (``tests/activities/test_content.py`` fails when they differ: edit the
app's copy, then copy it here). The server reads only what it needs to pick
questions and check answers; the words are the app's to show. Track and film
ids come from the demo catalogue (``rooms/catalogue.py``).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from app.db.enums import ActivityKind, SelectionCategory
from app.modules.rooms.catalogue import CATALOGUE

PACKAGE: Final = Path(__file__).with_name("content.json")
PRIVATE_PACKAGE: Final = Path(__file__).with_name("private_content.json")

HANGOUT_CATEGORIES: Final = ("where", "mood", "when")
PETALS_HINTS: Final = ("campus slang", "everyday word")


@dataclass(frozen=True, slots=True)
class GuessMeQuestion:
    id: str
    # A profile answer: a selection category, or the intent.
    field: SelectionCategory | None


@dataclass(frozen=True, slots=True)
class Content:
    choice_rounds: dict[ActivityKind, int]
    choice_questions: dict[ActivityKind, tuple[str, ...]]
    guess_me_rounds: int
    guess_me_options: int
    guess_me_questions: tuple[GuessMeQuestion, ...]
    two_truths_statements: int
    statement_min: int
    statement_max: int
    written_questions: dict[ActivityKind, tuple[str, ...]]
    answer_min: int
    answer_max: int
    hangout_max_picks: int
    hangout_options: dict[str, tuple[str, ...]]
    bingo_items: tuple[str, ...]
    track_ids: tuple[str, ...]
    movie_options: int
    movie_max_rounds: int
    movie_ids: tuple[str, ...]
    likely_rounds: int
    likely_ids: tuple[str, ...]
    never_rounds: int
    never_ids: tuple[str, ...]
    # Name Place Animal Thing: the longest answer per field (characters), the
    # app's timer, how long after it the server still takes an answer
    # (seconds), and the letters a round may draw (A-Z without Q, X and Z).
    name_rounds: int
    name_field_max: int
    name_seconds: int
    name_grace: int
    name_letters: str
    sps_wins: int
    sps_max_rounds: int
    # Book Cricket: legal balls in an innings, and the most balls (no-balls
    # included) before it ends anyway.
    cricket_legal_balls: int
    cricket_max_balls: int
    # Petals: wrong letters allowed and the number of server-chosen offers.
    petals_wrong: int
    petals_offers: int
    # Rough Sketch: guesses, point/byte/coordinate limits and drawing time.
    sketch_guesses: int
    sketch_max_points: int
    sketch_max_bytes: int
    sketch_max_coordinate: int
    sketch_draw_seconds: int


@dataclass(frozen=True, slots=True)
class PetalsWord:
    word: str
    hint: str


@dataclass(frozen=True, slots=True)
class PromptCard:
    """An After dark card: its id and its words (shown only inside a run view)."""

    id: str
    prompt: str


@dataclass(frozen=True, slots=True)
class PrivateContent:
    petals_words: tuple[PetalsWord, ...]
    sketch_words: tuple[str, ...]
    # After dark (spec, Content): two packs and the Truth or Dare deck.
    likely_after_dark: tuple[PromptCard, ...] = ()
    likely_after_dark_rounds: int = 0
    never_after_dark: tuple[PromptCard, ...] = ()
    never_after_dark_rounds: int = 0
    truths: tuple[PromptCard, ...] = ()
    dares: tuple[PromptCard, ...] = ()


_GUESS_ME_FIELDS: Final[dict[str, SelectionCategory | None]] = {
    "firstHangout": SelectionCategory.HANGOUT,
    "campusRhythm": SelectionCategory.RHYTHM,
    "vibes": SelectionCategory.VIBE,
    "interests": SelectionCategory.INTEREST,
    "intention": None,
}


# The games that draw their rounds from a list, and the list (Name Place Animal
# Thing draws a letter a round).
_ROUNDS_FROM: Final = (
    ("thisOrThat", "questions"),
    ("wouldYouRather", "questions"),
    ("guessMe", "questions"),
    ("whoMoreLikely", "questions"),
    ("neverHaveIEver", "statements"),
)


def _ids(items: list[dict[str, Any]]) -> tuple[str, ...]:
    return tuple(str(item["id"]) for item in items)


def _check_rounds(raw: dict[str, Any]) -> None:
    """A game can't play more rounds than it has questions (letters, for the name
    game): a run would come up short and never finish."""
    pools = {game: {str(item["id"]) for item in raw[game][key]} for game, key in _ROUNDS_FROM}
    pools["nameGame"] = set(str(raw["nameGame"]["letters"]))
    for game, pool in pools.items():
        rounds = int(raw[game]["rounds"])
        if not 1 <= rounds <= len(pool):
            raise ValueError(f"{game} plays {rounds} rounds from {len(pool)} different questions")


def load(path: Path = PACKAGE) -> Content:
    raw = json.loads(path.read_text(encoding="utf-8"))
    _check_rounds(raw)
    written = (raw["ourQuestions"], raw["campusMemory"])
    if len({(w["answerMin"], w["answerMax"]) for w in written}) != 1:
        raise ValueError("Our Questions and Campus Memories share their answer limits")
    return Content(
        choice_rounds={
            ActivityKind.THIS_OR_THAT: int(raw["thisOrThat"]["rounds"]),
            ActivityKind.WOULD_YOU_RATHER: int(raw["wouldYouRather"]["rounds"]),
        },
        choice_questions={
            ActivityKind.THIS_OR_THAT: _ids(raw["thisOrThat"]["questions"]),
            ActivityKind.WOULD_YOU_RATHER: _ids(raw["wouldYouRather"]["questions"]),
        },
        guess_me_rounds=int(raw["guessMe"]["rounds"]),
        guess_me_options=int(raw["guessMe"]["options"]),
        guess_me_questions=tuple(
            GuessMeQuestion(id=str(q["id"]), field=_GUESS_ME_FIELDS[q["field"]])
            for q in raw["guessMe"]["questions"]
        ),
        two_truths_statements=int(raw["twoTruths"]["statements"]),
        statement_min=int(raw["twoTruths"]["statementMin"]),
        statement_max=int(raw["twoTruths"]["statementMax"]),
        written_questions={
            ActivityKind.OUR_QUESTIONS: _ids(raw["ourQuestions"]["questions"]),
            ActivityKind.CAMPUS_MEMORY: _ids(raw["campusMemory"]["questions"]),
        },
        answer_min=int(raw["ourQuestions"]["answerMin"]),
        answer_max=int(raw["ourQuestions"]["answerMax"]),
        hangout_max_picks=int(raw["firstHangout"]["maxPicks"]),
        hangout_options={
            str(step["category"]): tuple(str(option["value"]) for option in step["options"])
            for step in raw["firstHangout"]["steps"]
        },
        bingo_items=_ids(raw["campusBingo"]["items"]),
        track_ids=tuple(CATALOGUE.tracks),
        movie_options=int(raw["moviePick"]["options"]),
        movie_max_rounds=int(raw["moviePick"]["maxRounds"]),
        movie_ids=tuple(CATALOGUE.films),
        likely_rounds=int(raw["whoMoreLikely"]["rounds"]),
        likely_ids=_ids(raw["whoMoreLikely"]["questions"]),
        never_rounds=int(raw["neverHaveIEver"]["rounds"]),
        never_ids=_ids(raw["neverHaveIEver"]["statements"]),
        name_rounds=int(raw["nameGame"]["rounds"]),
        name_field_max=int(raw["nameGame"]["fieldMax"]),
        name_seconds=int(raw["nameGame"]["secondsToAnswer"]),
        name_grace=int(raw["nameGame"]["graceSeconds"]),
        name_letters=str(raw["nameGame"]["letters"]),
        sps_wins=int(raw["stonePaperScissors"]["winsNeeded"]),
        sps_max_rounds=int(raw["stonePaperScissors"]["maxRounds"]),
        cricket_legal_balls=int(raw["bookCricket"]["legalBalls"]),
        cricket_max_balls=int(raw["bookCricket"]["maxBalls"]),
        petals_wrong=int(raw["petals"]["wrongLetters"]),
        petals_offers=int(raw["petals"]["offers"]),
        sketch_guesses=int(raw["roughSketch"]["guesses"]),
        sketch_max_points=int(raw["roughSketch"]["maxPoints"]),
        sketch_max_bytes=int(raw["roughSketch"]["maxBytes"]),
        sketch_max_coordinate=int(raw["roughSketch"]["maxCoordinate"]),
        sketch_draw_seconds=int(raw["roughSketch"]["drawSeconds"]),
    )


CONTENT: Final = load()


# Truth or Dare's turns (rules/truth.py TURNS, which a test holds equal): a run deals
# this many truths and this many dares.
TRUTH_OR_DARE_DEAL: Final = 6


def load_private(path: Path = PRIVATE_PACKAGE) -> PrivateContent:
    """Load the sealed Petals and Rough Sketch word pools without echoing entries."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    petals_rows = raw.get("petals", {}).get("words")
    sketch_rows = raw.get("roughSketch", {}).get("words")
    if not isinstance(petals_rows, list):
        raise ValueError(f"{path.name}: petals.words: invalid list")
    if not isinstance(sketch_rows, list):
        raise ValueError(f"{path.name}: roughSketch.words: invalid list")

    petals_words: list[PetalsWord] = []
    seen_petals: set[str] = set()
    for index, row in enumerate(petals_rows):
        if not isinstance(row, dict):
            raise ValueError(f"{path.name}: petals.words[{index}]: invalid entry")
        word = row.get("word")
        hint = row.get("hint")
        if not isinstance(word, str) or re.fullmatch(r"[A-Z]{3,10}", word) is None:
            raise ValueError(f"{path.name}: petals.words[{index}]: invalid word")
        if not isinstance(hint, str) or hint not in PETALS_HINTS:
            raise ValueError(f"{path.name}: petals.words[{index}]: invalid hint")
        if word in seen_petals:
            raise ValueError(f"{path.name}: petals.words[{index}]: duplicate word")
        seen_petals.add(word)
        petals_words.append(PetalsWord(word=word, hint=hint))

    sketch_words: list[str] = []
    seen_sketch: set[str] = set()
    for index, word in enumerate(sketch_rows):
        if (
            not isinstance(word, str)
            or not 2 <= len(word) <= 24
            or re.fullmatch(r"[A-Za-z]+( [A-Za-z]+)*", word) is None
        ):
            raise ValueError(f"{path.name}: roughSketch.words[{index}]: invalid word")
        key = word.casefold().replace(" ", "")
        if key in seen_sketch:
            raise ValueError(f"{path.name}: roughSketch.words[{index}]: duplicate word")
        seen_sketch.add(key)
        sketch_words.append(word)

    likely = _prompt_cards(raw, path, "whoMoreLikelyAfterDark", "questions", r"wmlad-\d{2}")
    never = _prompt_cards(raw, path, "neverHaveIEverAfterDark", "statements", r"nhiad-\d{2}")
    truths = _prompt_cards(raw, path, "truthOrDare", "truths", r"tod-t-\d{2}")
    dares = _prompt_cards(raw, path, "truthOrDare", "dares", r"tod-d-\d{2}")
    # A run deals this many of each; all six turns may pick the same kind.
    for key, cards in (("truths", truths), ("dares", dares)):
        if len(cards) < TRUTH_OR_DARE_DEAL:
            raise ValueError(f"{path.name}: truthOrDare.{key}: fewer cards than turns")
    return PrivateContent(
        tuple(petals_words),
        tuple(sketch_words),
        likely_after_dark=likely,
        likely_after_dark_rounds=_rounds(raw, path, "whoMoreLikelyAfterDark", len(likely)),
        never_after_dark=never,
        never_after_dark_rounds=_rounds(raw, path, "neverHaveIEverAfterDark", len(never)),
        truths=truths,
        dares=dares,
    )


# An After dark card's words: long enough to be a card, short enough for a phone.
PROMPT_MIN: Final = 8
PROMPT_MAX: Final = 140


def _prompt_cards(
    raw: dict[str, Any], path: Path, game: str, key: str, id_pattern: str
) -> tuple[PromptCard, ...]:
    """One After dark list, checked. An error names where the problem is and never a
    card's words, so a bad file can't put them in a log."""
    rows = raw.get(game, {}).get(key) if isinstance(raw.get(game), dict) else None
    where = f"{path.name}: {game}.{key}"
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"{where}: invalid list")
    cards: list[PromptCard] = []
    seen_ids: set[str] = set()
    seen_prompts: set[str] = set()
    for index, row in enumerate(rows):
        card_id = row.get("id") if isinstance(row, dict) else None
        prompt = row.get("prompt") if isinstance(row, dict) else None
        if not isinstance(card_id, str) or re.fullmatch(id_pattern, card_id) is None:
            raise ValueError(f"{where}[{index}]: invalid id")
        if (
            not isinstance(prompt, str)
            or not PROMPT_MIN <= len(prompt) <= PROMPT_MAX
            or prompt != prompt.strip()
            or any(ord(c) < 32 for c in prompt)
        ):
            raise ValueError(f"{where}[{index}]: invalid prompt")
        if card_id in seen_ids or prompt.casefold() in seen_prompts:
            raise ValueError(f"{where}[{index}]: duplicate card")
        seen_ids.add(card_id)
        seen_prompts.add(prompt.casefold())
        cards.append(PromptCard(id=card_id, prompt=prompt))
    return tuple(cards)


def _rounds(raw: dict[str, Any], path: Path, game: str, available: int) -> int:
    rounds = raw[game].get("rounds")
    if not isinstance(rounds, int) or not 1 <= rounds <= available:
        raise ValueError(f"{path.name}: {game}.rounds: more rounds than cards")
    return rounds


PRIVATE: Final = load_private()
