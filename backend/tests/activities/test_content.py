"""One source of truth for activity content: the server's copy is the app's."""

from __future__ import annotations

import json
import math
import re
import string
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.db.enums import ActivityKind
from app.modules.activities.content import (
    CONTENT,
    PACKAGE,
    PETALS_HINTS,
    PRIVATE,
    PRIVATE_PACKAGE,
    ChoiceCard,
    load,
    load_private,
)
from app.modules.rooms.catalogue import CATALOGUE

FRONTEND = Path(__file__).resolve().parents[3] / "frontend" / "src" / "data"


# The app keeps each big question deck in a file of its own, so that it is fetched
# only when a game needs it: section -> (the key its cards sit under, the app's file).
APP_DECKS = {
    "thisOrThat": ("questions", "thisOrThat.json"),
    "wouldYouRather": ("questions", "wouldYouRather.json"),
    "whoMoreLikely": ("questions", "whoMoreLikely.json"),
    "neverHaveIEver": ("statements", "neverHaveIEver.json"),
}


def test_the_servers_package_is_the_apps_files_joined() -> None:
    app = json.loads((FRONTEND / "duoActivities.json").read_text(encoding="utf-8"))
    for section, (key, name) in APP_DECKS.items():
        assert key not in app[section], f"{section}.{key} belongs in frontend/src/data/decks/{name}"
        app[section][key] = json.loads((FRONTEND / "decks" / name).read_text(encoding="utf-8"))
    server = json.loads(PACKAGE.read_text(encoding="utf-8"))
    assert server.keys() == app.keys()
    for section, cards in app.items():
        assert server[section] == cards, (
            f"backend/app/modules/activities/content.json differs from the app's {section} "
            "(frontend/src/data/duoActivities.json and decks/): make them say the same"
        )


def test_song_swap_and_movie_pick_use_the_demo_catalogue() -> None:
    assert CONTENT.track_ids == tuple(CATALOGUE.tracks)
    assert CONTENT.movie_ids == tuple(CATALOGUE.films)
    assert "MOVIE_PICK_OPTIONS" not in (FRONTEND / "movies.ts").read_text(encoding="utf-8")
    assert CONTENT.movie_options == 4


def test_the_package_is_well_formed() -> None:
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    for section in ("thisOrThat", "wouldYouRather"):
        assert len(raw[section]["questions"]) >= raw[section]["rounds"]
    assert {step["category"] for step in raw["firstHangout"]["steps"]} == {"where", "mood", "when"}
    assert len(CONTENT.guess_me_questions) >= CONTENT.guess_me_rounds


def test_new_content_loads() -> None:
    assert (CONTENT.likely_rounds, CONTENT.never_rounds) == (6, 6)
    assert CONTENT.name_rounds == 3
    assert (CONTENT.name_field_max, CONTENT.name_seconds, CONTENT.name_grace) == (40, 60, 30)
    letters = CONTENT.name_letters
    assert not {"Q", "X", "Z"} & set(letters)
    assert set(letters) <= set(string.ascii_uppercase)
    assert letters == "".join(sorted(set(letters)))
    assert len(letters) >= CONTENT.name_rounds
    assert (CONTENT.cricket_legal_balls, CONTENT.cricket_max_balls) == (6, 16)


def test_this_or_that_deals_a_hand_of_ten_and_campus_plays_five() -> None:
    assert CONTENT.choice_rounds[ActivityKind.THIS_OR_THAT] == 10
    assert CONTENT.campus_rounds == 5


def test_wave2_content_loads() -> None:
    assert (
        CONTENT.petals_wrong,
        CONTENT.petals_offers,
        CONTENT.sketch_guesses,
        CONTENT.sketch_max_points,
        CONTENT.sketch_max_bytes,
        CONTENT.sketch_max_coordinate,
        CONTENT.sketch_draw_seconds,
    ) == (7, 3, 3, 600, 24576, 1000, 60)


def test_private_words_are_well_formed() -> None:
    assert len(PRIVATE.petals_words) == 60
    assert len(PRIVATE.sketch_words) == 80
    assert {word.hint for word in PRIVATE.petals_words} == set(PETALS_HINTS)
    assert load_private(PRIVATE_PACKAGE) == PRIVATE


def _malformed_petals_word(raw: dict[str, Any], value: str) -> str:
    raw["petals"]["words"][0]["word"] = value
    return str(value)


def _malformed_petals_hint(raw: dict[str, Any]) -> str:
    raw["petals"]["words"][0]["hint"] = "slang"
    return "slang"


def _duplicate_petals_word(raw: dict[str, Any]) -> str:
    value = raw["petals"]["words"][0]["word"]
    raw["petals"]["words"][1] = raw["petals"]["words"][0]
    return str(value)


def _malformed_sketch_word(raw: dict[str, Any], value: str) -> str:
    raw["roughSketch"]["words"][0] = value
    return str(value)


def _duplicate_sketch_word(raw: dict[str, Any]) -> str:
    value = raw["roughSketch"]["words"][0].upper().replace(" ", "")
    raw["roughSketch"]["words"][1] = value
    return str(value)


BAD_PRIVATE: dict[str, tuple[str, Callable[[dict[str, Any]], str]]] = {
    "Petals word with a space": (
        r"petals\.words\[0\]",
        lambda raw: _malformed_petals_word(raw, "PRO XY"),
    ),
    "lower-case Petals word": (
        r"petals\.words\[0\]",
        lambda raw: _malformed_petals_word(raw, "proxy"),
    ),
    "short Petals word": (r"petals\.words\[0\]", lambda raw: _malformed_petals_word(raw, "AB")),
    "long Petals word": (
        r"petals\.words\[0\]",
        lambda raw: _malformed_petals_word(raw, "ABCDEFGHIJK"),
    ),
    "unknown Petals hint": (r"petals\.words\[0\]", _malformed_petals_hint),
    "duplicate Petals word": (r"petals\.words\[1\]", _duplicate_petals_word),
    "sketch word with a digit": (
        r"roughSketch\.words\[0\]",
        lambda raw: _malformed_sketch_word(raw, "Cycle 2"),
    ),
    "short sketch word": (r"roughSketch\.words\[0\]", lambda raw: _malformed_sketch_word(raw, "A")),
    "long sketch word": (
        r"roughSketch\.words\[0\]",
        lambda raw: _malformed_sketch_word(raw, "A" * 25),
    ),
    "duplicate sketch word ignoring case and spaces": (
        r"roughSketch\.words\[1\]",
        _duplicate_sketch_word,
    ),
}


@pytest.mark.parametrize("case", tuple(BAD_PRIVATE))
def test_a_malformed_private_file_is_refused(tmp_path: Path, case: str) -> None:
    pattern, spoil = BAD_PRIVATE[case]
    raw = json.loads(PRIVATE_PACKAGE.read_text(encoding="utf-8"))
    refused_word = spoil(raw)
    path = tmp_path / "private_content.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(ValueError, match=pattern) as error:
        load_private(path)
    assert refused_word not in str(error.value)


def test_private_words_never_reach_the_app() -> None:
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    assert "words" not in raw["petals"]
    assert "words" not in raw["roughSketch"]
    assert all(
        b"private_content" not in path.read_bytes()
        for path in FRONTEND.rglob("*")
        if path.is_file()
    )


def test_new_lines_complete_their_sentence() -> None:
    """A prompt follows "Who's more likely to"; a statement follows "Never have I ever"."""
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    lines = [q["prompt"] for q in raw["whoMoreLikely"]["questions"]] + [
        s["text"] for s in raw["neverHaveIEver"]["statements"]
    ]
    for line in lines:
        assert line[0].islower(), line
        assert not line.endswith("."), line
        assert not line.lower().startswith(("to ", "who", "never", "i ")), line


# --- the package is checked as it loads ------------------------------------------------------


def _likely_rounds_past_its_questions(raw: dict[str, Any]) -> None:
    raw["whoMoreLikely"]["rounds"] = len(raw["whoMoreLikely"]["questions"]) + 1


def _never_down_to_five_statements(raw: dict[str, Any]) -> None:
    raw["neverHaveIEver"]["statements"] = raw["neverHaveIEver"]["statements"][:5]


def _this_or_that_one_question_many_times(raw: dict[str, Any]) -> None:
    # As many entries as before, but one question: repeats don't make rounds.
    questions = raw["thisOrThat"]["questions"]
    raw["thisOrThat"]["questions"] = [questions[0]] * len(questions)


def _campus_rounds_past_the_plain_cards(raw: dict[str, Any]) -> None:
    # Campus deals from the cards that aren't tiebreakers: more rounds than those would
    # load and then fail at the first invitation.
    questions = raw["thisOrThat"]["questions"]
    raw["thisOrThat"]["campusRounds"] = sum(not q.get("tiebreak") for q in questions) + 1


def _guess_me_no_rounds(raw: dict[str, Any]) -> None:
    raw["guessMe"]["rounds"] = 0


def _name_game_two_letters(raw: dict[str, Any]) -> None:
    raw["nameGame"]["letters"] = "AB"


BAD_PACKAGES: dict[str, tuple[str, Callable[[dict[str, Any]], None]]] = {
    "more rounds than questions": ("whoMoreLikely", _likely_rounds_past_its_questions),
    "fewer statements than rounds": ("neverHaveIEver", _never_down_to_five_statements),
    "one question repeated": ("thisOrThat", _this_or_that_one_question_many_times),
    "more Campus rounds than plain cards": ("thisOrThat", _campus_rounds_past_the_plain_cards),
    "no rounds at all": ("guessMe", _guess_me_no_rounds),
    "fewer letters than rounds": ("nameGame", _name_game_two_letters),
}


@pytest.mark.parametrize("case", list(BAD_PACKAGES))
def test_a_package_with_too_few_questions_for_its_rounds_is_refused(
    tmp_path: Path, case: str
) -> None:
    game, spoil = BAD_PACKAGES[case]
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    spoil(raw)
    bad = tmp_path / "content.json"
    bad.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(ValueError, match=game):
        load(bad)


def test_the_real_package_loads_as_it_is() -> None:
    assert load(PACKAGE) == CONTENT


# --- the cards' own fields (themes, tones, acts, flags) ---------------------------------------


def test_choice_cards_follow_the_file() -> None:
    """The deal's view of This or That and Would You Rather: every card, in file order,
    with its theme and whether it's a tiebreak (never, for Would You Rather)."""
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    for kind, game in (
        (ActivityKind.THIS_OR_THAT, "thisOrThat"),
        (ActivityKind.WOULD_YOU_RATHER, "wouldYouRather"),
    ):
        questions = raw[game]["questions"]
        assert CONTENT.choice_cards[kind] == tuple(
            ChoiceCard(id=q["id"], theme=q["theme"], tiebreak=q.get("tiebreak", False))
            for q in questions
        )
        assert (
            tuple(card.id for card in CONTENT.choice_cards[kind])
            == (CONTENT.choice_questions[kind])
        )
    assert not any(card.tiebreak for card in CONTENT.choice_cards[ActivityKind.WOULD_YOU_RATHER])


def test_this_or_that_has_a_full_deal_in_every_theme() -> None:
    """A game deals nine cards from nine themes, then a tiebreak last. Every theme keeps
    at least 20 cards for that and there are at least 24 tiebreaks, so a pair that
    plays often still gets fresh cards."""
    cards = CONTENT.choice_cards[ActivityKind.THIS_OR_THAT]
    themed = Counter(card.theme for card in cards if not card.tiebreak)
    assert len(themed) == 9, themed
    assert min(themed.values()) >= 20, themed
    assert sum(card.tiebreak for card in cards) >= 24


def _card(raw: dict[str, Any], game: str, index: int = 0) -> dict[str, Any]:
    key = "statements" if game == "neverHaveIEver" else "questions"
    card: dict[str, Any] = raw[game][key][index]
    return card


def _set(game: str, field: str, value: Any, index: int = 0) -> Callable[[dict[str, Any]], None]:
    def spoil(raw: dict[str, Any]) -> None:
        _card(raw, game, index)[field] = value

    return spoil


def _set_option(
    field: str, value: Any, game: str = "thisOrThat"
) -> Callable[[dict[str, Any]], None]:
    def spoil(raw: dict[str, Any]) -> None:
        _card(raw, game)["options"][0][field] = value

    return spoil


def _without(game: str, field: str) -> Callable[[dict[str, Any]], None]:
    def spoil(raw: dict[str, Any]) -> None:
        del _card(raw, game)[field]

    return spoil


def _both_rare(raw: dict[str, Any]) -> None:
    for option in _card(raw, "wouldYouRather")["options"]:
        option["rare"] = True


def _three_options(raw: dict[str, Any]) -> None:
    options = _card(raw, "thisOrThat")["options"]
    options.append(dict(options[0]))


def _same_id_twice_in_a_deck(raw: dict[str, Any]) -> None:
    _card(raw, "whoMoreLikely", 5)["id"] = _card(raw, "whoMoreLikely", 2)["id"]


def _same_id_in_two_sections(raw: dict[str, Any]) -> None:
    raw["campusMemory"]["questions"][0]["id"] = raw["ourQuestions"]["questions"][0]["id"]


def _rare_on_a_tiebreak(raw: dict[str, Any]) -> None:
    card = next(q for q in raw["thisOrThat"]["questions"] if q.get("tiebreak"))
    card["options"][0]["rare"] = True


def _not_a_card(raw: dict[str, Any]) -> None:
    raw["neverHaveIEver"]["statements"][0] = "slept in the library"


BAD_CARDS: dict[str, tuple[str, Callable[[dict[str, Any]], None]]] = {
    "unknown This or That theme": (
        r"thisOrThat\.questions\[0\]: tt-[a-z-]+: unknown theme 'sports'",
        _set("thisOrThat", "theme", "sports"),
    ),
    "a Would You Rather card with a This or That theme": (
        r"wouldYouRather\.questions\[0\]: .*unknown theme 'weekend'",
        _set("wouldYouRather", "theme", "weekend"),
    ),
    "no theme": (
        r"thisOrThat\.questions\[0\]: .*unknown theme None",
        _without("thisOrThat", "theme"),
    ),
    "unknown tone": (
        r"whoMoreLikely\.questions\[0\]: .*unknown tone 'savage'",
        _set("whoMoreLikely", "tone", "savage"),
    ),
    "act 3 (Wave 3's)": (
        r"neverHaveIEver\.statements\[0\]: .*unknown act 3",
        _set("neverHaveIEver", "act", 3),
    ),
    "act 0": (r"unknown act 0", _set("neverHaveIEver", "act", 0)),
    "act as text": (r"unknown act '1'", _set("neverHaveIEver", "act", "1")),
    "act as a boolean": (r"unknown act True", _set("neverHaveIEver", "act", True)),
    "act as a float": (r"unknown act 1\.0", _set("neverHaveIEver", "act", 1.0)),
    "tiebreak as text": (r"tiebreak must be true", _set("thisOrThat", "tiebreak", "yes")),
    "tiebreak written as false": (r"tiebreak must be true", _set("thisOrThat", "tiebreak", False)),
    "plannable as a number": (r"plannable must be true", _set("neverHaveIEver", "plannable", 1)),
    "rare as text": (r"rare must be true", _set_option("rare", "true")),
    "rare on both options": (
        r"wouldYouRather\.questions\[0\]: .*only one option can be rare",
        _both_rare,
    ),
    "a tiebreak on Would You Rather": (
        r"wouldYouRather\.questions\[0\]: unknown field tiebreak",
        _set("wouldYouRather", "tiebreak", True),
    ),
    "a tiebreak on Who's More Likely": (
        r"whoMoreLikely\.questions\[0\]: unknown field tiebreak",
        _set("whoMoreLikely", "tiebreak", True),
    ),
    "a misspelt flag": (r"unknown field plannabel", _set("neverHaveIEver", "plannabel", True)),
    "an unknown option field": (r"unknown option field rarity", _set_option("rarity", True)),
    "three options": (r"needs exactly two options", _three_options),
    "the same id twice in a deck": (
        r"whoMoreLikely\.questions\[5\]: duplicate id 'wml-[a-z0-9-]+' "
        r"\(whoMoreLikely\.questions\[2\]\)",
        _same_id_twice_in_a_deck,
    ),
    "the same id in two sections": (
        r"campusMemory\.questions\[0\]: duplicate id 'oq-[a-z-]+' \(ourQuestions\.questions\[0\]\)",
        _same_id_in_two_sections,
    ),
    "an id over 32 characters": (
        r"thisOrThat\.questions\[0\]: an id is lowercase kebab",
        _set("thisOrThat", "id", "tt-" + "a" * 30),
    ),
    "an id with another game's prefix": (
        r"wouldYouRather\.questions\[0\]: an id is lowercase kebab, starts wyr-",
        _set("wouldYouRather", "id", "tt-new-card"),
    ),
    "an id in capitals": (
        r"an id is lowercase kebab",
        _set("neverHaveIEver", "id", "nhie-New-Card"),
    ),
    "a This or That prompt over 60": (
        r"prompt must be text of at most 60 characters",
        _set("thisOrThat", "prompt", "A" * 60 + "?"),
    ),
    "a This or That label over 18": (
        r"label must be text of at most 18 characters",
        _set_option("label", "A" * 19),
    ),
    "a Would You Rather prompt over 110": (
        r"prompt must be text of at most 110 characters",
        _set("wouldYouRather", "prompt", "A" * 110 + "?"),
    ),
    "a Would You Rather label over 28": (
        r"label must be text of at most 28 characters",
        _set_option("label", "A" * 29, "wouldYouRather"),
    ),
    "a Who's More Likely prompt over 70": (
        r"prompt must be text of at most 70 characters",
        _set("whoMoreLikely", "prompt", "a" * 71),
    ),
    "a Never Have I Ever line over 80": (
        r"text must be text of at most 80 characters",
        _set("neverHaveIEver", "text", "a" * 81),
    ),
    "an option's starter over 80": (
        r"starter must be text of at most 80 characters",
        _set_option("starter", "A" * 80 + "?"),
    ),
    "a card's starter over 80": (
        r"neverHaveIEver\.statements\[0\]: .*starter must be text of at most 80",
        _set("neverHaveIEver", "starter", "A" * 80 + "?"),
    ),
    "an empty prompt": (r"prompt must be text", _set("whoMoreLikely", "prompt", "")),
    "a prompt with a trailing space": (
        r"prompt must be text",
        _set("thisOrThat", "prompt", "A or B? "),
    ),
    "an empty phrase": (r"phrase must be text", _set_option("phrase", "")),
    "a card that isn't an object": (r"neverHaveIEver\.statements\[0\]: not an object", _not_a_card),
    "a line break inside a prompt": (
        r"prompt must be text",
        _set("whoMoreLikely", "prompt", "finish a whole Maggi\nat 2 AM"),
    ),
    "a tab inside a starter": (r"starter must be text", _set_option("starter", "Which\tone?")),
    "a rare option on a tiebreak": (r"a tiebreak card has no rare option", _rare_on_a_tiebreak),
}


@pytest.mark.parametrize("case", list(BAD_CARDS))
def test_a_badly_written_card_is_refused(tmp_path: Path, case: str) -> None:
    pattern, spoil = BAD_CARDS[case]
    raw = json.loads(PACKAGE.read_text(encoding="utf-8"))
    spoil(raw)
    bad = tmp_path / "content.json"
    bad.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(ValueError, match=rf"^content\.json: .*{pattern}"):
        load(bad)


# --- the copy: how the cards read side by side ------------------------------------------------


# The four question decks, and where each keeps its cards.
DECKS = (
    ("thisOrThat", "questions"),
    ("wouldYouRather", "questions"),
    ("whoMoreLikely", "questions"),
    ("neverHaveIEver", "statements"),
)
# The ideas that kept coming back while the cards were written.
IDEAS = ("8 am", "fest", "dance", "chai", "rain", "song", "maggi", "canteen", "exam")


def _package() -> dict[str, Any]:
    raw: dict[str, Any] = json.loads(PACKAGE.read_text(encoding="utf-8"))
    return raw


def _starters(node: Any) -> list[str]:
    """Every conversation starter in a part of the package, wherever its game keeps them."""
    if isinstance(node, dict):
        found: list[str] = []
        for key, value in node.items():
            if key == "starter" and isinstance(value, str):
                found.append(value)
            else:
                found.extend(_starters(value))
        return found
    if isinstance(node, list):
        return [starter for item in node for starter in _starters(item)]
    return []


def _opening(starter: str) -> str:
    return " ".join(re.sub(r"[^a-z' ]", "", starter.lower()).split()[:2])


def test_starters_vary_within_each_game() -> None:
    """Starters are read side by side, so they mustn't sound alike. In each game no
    opening (the first two words) starts more than one starter in twenty, and no
    lead-in ("Okay,", "Wait,") more than two. In the whole package no starter appears
    twice and "okay" and "be honest" at most twice; and nothing in it has an
    exclamation mark."""
    raw = _package()
    every: list[str] = []
    for game, part in raw.items():
        starters = _starters(part)
        every += starters
        limit = math.ceil(len(starters) / 20)
        crowded = {o: n for o, n in Counter(map(_opening, starters)).items() if n > limit}
        assert not crowded, (game, limit, crowded)
        lead_ins = Counter(
            match.group(1).lower()
            for starter in starters
            if (match := re.match(r"^([A-Za-z']+)[,:]", starter))
        )
        assert all(n <= 2 for n in lead_ins.values()), (game, lead_ins)
    assert len(every) > 100  # every game's starters, not one game's
    assert [s for s, n in Counter(every).items() if n > 1] == []
    assert sum("okay" in starter.lower() for starter in every) <= 2
    package = PACKAGE.read_text(encoding="utf-8")
    assert package.lower().count("be honest") <= 2
    assert "!" not in package


def test_ideas_spread_across_each_deck() -> None:
    """An idea that keeps coming back (chai, the fest, an exam...) is in no more than one
    card in twenty of a deck, its starters included."""
    raw = _package()
    for game, key in DECKS:
        cards = raw[game][key]
        limit = math.ceil(len(cards) / 20)
        words = {card["id"]: json.dumps({**card, "id": ""}).lower() for card in cards}
        for idea in IDEAS:
            hits = [i for i, text in words.items() if re.search(rf"\b{idea}\b", text)]
            assert len(hits) <= limit, (game, idea, limit, hits)


def test_never_lines_name_nobody() -> None:
    """A Never Have I Ever line is also shown as "Kavya has ...", so it never says my,
    me or I ("Kavya has lent my notes"), except inside words quoted as said ("told an
    examiner 'I knew this last night'")."""
    quoted = re.compile(r"(?<!\w)'.*?'(?!\w)")
    for statement in _package()["neverHaveIEver"]["statements"]:
        line = quoted.sub("", statement["text"])
        assert not re.search(r"\b(?:my|me|i)\b", line, re.IGNORECASE), statement["id"]


def test_never_starters_hold_whoever_has() -> None:
    """A Never Have I Ever starter shows when either of you has (or both), and either
    of you may send it, so it never asks the reader about a time they did it; and it
    never reads against its statement."""
    never = _package()["neverHaveIEver"]["statements"]
    presumes = re.compile(r"\b(?:did|were|was) (?:you|it)\b|\bwas worth\b")
    for item in never:
        assert not presumes.search(item["starter"].lower()), item["id"]
    on_time = next(item for item in never if item["id"] == "nhie-library-book-on-time")
    assert "overdue" not in on_time["starter"].lower()
