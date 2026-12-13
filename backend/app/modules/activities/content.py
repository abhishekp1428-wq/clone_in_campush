"""The activity content package: which questions exist, and what an answer may be.

``content.json`` is the app's ``frontend/src/data/duoActivities.json`` with the
four question decks in ``frontend/src/data/decks/`` put back (the app fetches each
deck only when its game needs it). ``tests/activities/test_content.py`` fails when
they differ: edit the app's files, then make this one say the same. The server
reads only what it needs to pick questions and check answers; the words are the
app's to show. Track and film ids come from the demo catalogue
(``rooms/catalogue.py``).
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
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
class ChoiceCard:
    """A This or That or Would You Rather card, as a deal needs it: a tiebreak card
    (This or That only) splits people about in half and is dealt last."""

    id: str
    theme: str
    tiebreak: bool


@dataclass(frozen=True, slots=True)
class Content:
    choice_rounds: dict[ActivityKind, int]
    choice_questions: dict[ActivityKind, tuple[str, ...]]
    # The same cards in file order, with what a deal reads.
    choice_cards: dict[ActivityKind, tuple[ChoiceCard, ...]]
    # Campus This or That (a game from the feed): its own round count, so the Duo's
    # longer hand never changes it.
    campus_rounds: int
    guess_me_rounds: int
    guess_me_options: int
    guess_me_questions: tuple[GuessMeQuestion, ...]
    written_questions: dict[ActivityKind, tuple[str, ...]]
    answer_min: int
    answer_max: int
    hangout_max_picks: int
    hangout_options: dict[str, tuple[str, ...]]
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


def _choice_cards(items: list[dict[str, Any]]) -> tuple[ChoiceCard, ...]:
    return tuple(
        ChoiceCard(id=str(q["id"]), theme=str(q["theme"]), tiebreak=q.get("tiebreak") is True)
        for q in items
    )


# How the four question decks are written, so a card fits its place on a phone. An
# id is also an answer's round key, a 40-character column, and later waves add
# suffixes to it; a starter is the opener a reveal offers, and "Talk about it" puts it
# in the draft whole, so it fits a Free message (80 characters, the plan's limit).
_ID_MAX: Final = 32
_STARTER_MAX: Final = 80
_KEBAB: Final = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
_OPTION_FIELDS: Final = frozenset({"label", "phrase", "rare", "starter"})


@dataclass(frozen=True, slots=True)
class _Deck:
    game: str
    key: str
    prefix: str
    # The card's words ("prompt" or "text") and their limit in characters.
    line: str
    line_max: int
    # The field every card carries (theme, tone or act) and its values.
    tag: str
    tags: tuple[str | int, ...]
    # Optional card flags: written as true, or left out.
    flags: frozenset[str] = frozenset()
    # Two options, each with a label of at most this many characters; None for a
    # card with a single starter.
    label_max: int | None = None


_DECKS: Final = (
    _Deck(
        "thisOrThat",
        "questions",
        "tt-",
        "prompt",
        60,
        "theme",
        ("food", "campus", "weekend", "screen", "music", "travel", "habits", "social", "whatif"),
        flags=frozenset({"tiebreak"}),
        label_max=18,
    ),
    _Deck(
        "wouldYouRather",
        "questions",
        "wyr-",
        "prompt",
        110,
        "theme",
        ("campus", "food", "social", "travel", "screen", "habits", "future", "whatif"),
        label_max=28,
    ),
    _Deck(
        "whoMoreLikely", "questions", "wml-", "prompt", 70, "tone", ("teasing", "chaotic", "sweet")
    ),
    _Deck(
        "neverHaveIEver",
        "statements",
        "nhie-",
        "text",
        80,
        "act",
        (1, 2),
        flags=frozenset({"plannable"}),
    ),
)


def _is_text(value: object, limit: int | None = None) -> bool:
    """Words on a card: a non-empty line without surrounding spaces, within `limit`."""
    return (
        isinstance(value, str)
        and value == value.strip() != ""
        and not any(ord(c) < 32 for c in value)
        and (limit is None or len(value) <= limit)
    )


def _option_problem(option: object, label_max: int) -> str | None:
    if not isinstance(option, dict):
        return "an option is not an object"
    if unknown := sorted(set(option) - _OPTION_FIELDS):
        return f"unknown option field {', '.join(unknown)}"
    if not _is_text(option.get("label"), label_max):
        return f"an option's label must be text of at most {label_max} characters"
    if "phrase" in option and not _is_text(option["phrase"]):
        return "an option's phrase must be text"
    if "rare" in option and option["rare"] is not True:
        return "rare must be true or left out"
    if not _is_text(option.get("starter"), _STARTER_MAX):
        return f"an option's starter must be text of at most {_STARTER_MAX} characters"
    return None


def _card_problem(deck: _Deck, card: object) -> str | None:
    if not isinstance(card, dict):
        return "not an object"
    words = "options" if deck.label_max is not None else "starter"
    if unknown := sorted(set(card) - {"id", deck.line, deck.tag, words, *deck.flags}):
        return f"unknown field {', '.join(unknown)}"
    card_id = card.get("id")
    if (
        not isinstance(card_id, str)
        or len(card_id) > _ID_MAX
        or not card_id.startswith(deck.prefix)
        or _KEBAB.fullmatch(card_id) is None
    ):
        return f"an id is lowercase kebab, starts {deck.prefix}, at most {_ID_MAX} characters"
    if not _is_text(card.get(deck.line), deck.line_max):
        return f"{card_id}: {deck.line} must be text of at most {deck.line_max} characters"
    tag = card.get(deck.tag)
    if type(tag) is not type(deck.tags[0]) or tag not in deck.tags:
        return f"{card_id}: unknown {deck.tag} {tag!r}"
    for flag in sorted(deck.flags & set(card)):
        if card[flag] is not True:
            return f"{card_id}: {flag} must be true or left out"
    if deck.label_max is None:
        if not _is_text(card.get("starter"), _STARTER_MAX):
            return f"{card_id}: starter must be text of at most {_STARTER_MAX} characters"
        return None
    options = card.get("options")
    if not isinstance(options, list) or len(options) != 2:
        return f"{card_id}: needs exactly two options"
    for option in options:
        if problem := _option_problem(option, deck.label_max):
            return f"{card_id}: {problem}"
    if all("rare" in option for option in options):
        return f"{card_id}: only one option can be rare"
    # A tiebreak splits people about in half, so neither side is a rare pick.
    if "tiebreak" in card and any("rare" in option for option in options):
        return f"{card_id}: a tiebreak card has no rare option"
    return None


def _every_id(node: object, where: str = "") -> Iterator[tuple[str, object]]:
    """Each `id` in the package, with where it is (``thisOrThat.questions[3]``)."""
    if isinstance(node, dict):
        if "id" in node:
            yield where, node["id"]
        for key, value in node.items():
            yield from _every_id(value, f"{where}.{key}" if where else str(key))
    elif isinstance(node, list):
        for index, item in enumerate(node):
            yield from _every_id(item, f"{where}[{index}]")


def _check_cards(raw: dict[str, Any], path: Path) -> None:
    """Every card of the four question decks is written as the style sheet says, and
    no id appears twice anywhere in the package (an id names a round for good)."""
    for deck in _DECKS:
        for index, card in enumerate(raw[deck.game][deck.key]):
            if problem := _card_problem(deck, card):
                raise ValueError(f"{path.name}: {deck.game}.{deck.key}[{index}]: {problem}")
    first: dict[object, str] = {}
    for where, card_id in _every_id(raw):
        if card_id in first:
            raise ValueError(f"{path.name}: {where}: duplicate id {card_id!r} ({first[card_id]})")
        first[card_id] = where


def _check_rounds(raw: dict[str, Any]) -> None:
    """A game can't play more rounds than it has questions (letters, for the name
    game): a run would come up short and never finish."""
    pools = {game: {str(item["id"]) for item in raw[game][key]} for game, key in _ROUNDS_FROM}
    pools["nameGame"] = set(str(raw["nameGame"]["letters"]))
    for game, pool in pools.items():
        rounds = int(raw[game]["rounds"])
        if not 1 <= rounds <= len(pool):
            raise ValueError(f"{game} plays {rounds} rounds from {len(pool)} different questions")
    # Campus deals from the cards that aren't tiebreakers, which close a Duo's hand.
    campus = int(raw["thisOrThat"]["campusRounds"])
    plain = len({str(q["id"]) for q in raw["thisOrThat"]["questions"] if not q.get("tiebreak")})
    if not 1 <= campus <= plain:
        raise ValueError(f"thisOrThat plays {campus} Campus rounds from {plain} plain questions")


def load(path: Path = PACKAGE) -> Content:
    raw = json.loads(path.read_text(encoding="utf-8"))
    _check_cards(raw, path)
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
        choice_cards={
            ActivityKind.THIS_OR_THAT: _choice_cards(raw["thisOrThat"]["questions"]),
            ActivityKind.WOULD_YOU_RATHER: _choice_cards(raw["wouldYouRather"]["questions"]),
        },
        campus_rounds=int(raw["thisOrThat"]["campusRounds"]),
        guess_me_rounds=int(raw["guessMe"]["rounds"]),
        guess_me_options=int(raw["guessMe"]["options"]),
        guess_me_questions=tuple(
            GuessMeQuestion(id=str(q["id"]), field=_GUESS_ME_FIELDS[q["field"]])
            for q in raw["guessMe"]["questions"]
        ),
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
