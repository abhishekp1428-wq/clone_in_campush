"""The After dark cards: server-only, well formed, and safe by construction.

They live only in ``private_content.json`` (spec, Resolved): the app sees a card
only inside a run view, when its rules allow. Dares are things done in the app
or the chat, never anything outside it (spec, Truth or Dare), and every card can
be skipped.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.modules.activities.content import (
    PRIVATE,
    PRIVATE_PACKAGE,
    TRUTH_OR_DARE_DEAL,
    load_private,
)
from app.modules.activities.rules import truth

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"

PACKS = {
    "likely_after_dark": (24, r"wmlad-\d{2}"),
    "never_after_dark": (30, r"nhiad-\d{2}"),
    "truths": (30, r"tod-t-\d{2}"),
    "dares": (30, r"tod-d-\d{2}"),
}
# Words that would take a dare outside the app: a photo, a place, money, contact
# details, another app, or meeting up. Whole words, any case.
OUTSIDE_THE_APP = (
    "photo",
    "photos",
    "pic",
    "pics",
    "picture",
    "selfie",
    "video",
    "location",
    "address",
    "number",
    "money",
    "pay",
    "upi",
    "instagram",
    "insta",
    "snap",
    "snapchat",
    "whatsapp",
    "meet",
    "come over",
    "hostel",
    "kiss",
    "call",
    "voice",
)


def _cards(pack: str) -> tuple[Any, ...]:
    cards: tuple[Any, ...] = getattr(PRIVATE, pack)
    return cards


@pytest.mark.parametrize("pack", tuple(PACKS))
def test_after_dark_content_loads(pack: str) -> None:
    count, pattern = PACKS[pack]
    cards = _cards(pack)
    assert len(cards) == count
    ids = [card.id for card in cards]
    assert len(set(ids)) == len(ids)
    assert all(re.fullmatch(pattern, card_id) for card_id in ids)
    for card in cards:
        assert 8 <= len(card.prompt) <= 140, card.id
        assert card.prompt == card.prompt.strip(), card.id
        assert not any(ord(c) < 32 for c in card.prompt), card.id
    assert len({card.prompt.casefold() for card in cards}) == len(cards)


def test_after_dark_rounds_fit() -> None:
    assert PRIVATE.likely_after_dark_rounds == 6
    assert PRIVATE.never_after_dark_rounds == 6
    assert PRIVATE.likely_after_dark_rounds <= len(PRIVATE.likely_after_dark)
    assert PRIVATE.never_after_dark_rounds <= len(PRIVATE.never_after_dark)


def test_pack_cards_complete_their_sentence() -> None:
    # "Who's more likely to …?" and "Never have I ever …": the card is the rest.
    for card in (*PRIVATE.likely_after_dark, *PRIVATE.never_after_dark):
        assert card.prompt[0].islower(), card.id
        assert not card.prompt.endswith((".", "?", "!")), card.id


def test_truths_are_questions_and_dares_are_asks() -> None:
    assert all(card.prompt.endswith("?") for card in PRIVATE.truths)
    assert all(card.prompt[0].isupper() for card in (*PRIVATE.truths, *PRIVATE.dares))


def test_dares_ask_for_nothing_outside_the_app() -> None:
    for card in PRIVATE.dares:
        words = card.prompt.casefold()
        for banned in OUTSIDE_THE_APP:
            assert re.search(rf"\b{re.escape(banned)}\b", words) is None, (card.id, banned)


def test_after_dark_cards_never_reach_the_app() -> None:
    prompts = [
        card.prompt.encode("utf-8")
        for pack in PACKS
        for card in _cards(pack)
        # Short prompts could match ordinary copy by chance; long ones can't.
        if len(card.prompt) >= 24
    ]
    assert prompts
    for folder in (FRONTEND / "src", FRONTEND / "public"):
        for path in folder.rglob("*"):
            if not path.is_file() or path.suffix in {".png", ".jpg", ".webp", ".woff2", ".mp4"}:
                continue
            body = path.read_bytes()
            for prompt in prompts:
                assert prompt not in body, path


def _drop(raw: dict[str, Any], key: str) -> str:
    raw.pop(key)
    return key


def _duplicate(raw: dict[str, Any], key: str, items: str) -> str:
    rows = raw[key][items] if items else raw[key]
    rows[1] = dict(rows[0])
    return str(rows[0]["prompt"])


def _bad_id(raw: dict[str, Any]) -> str:
    raw["truthOrDare"]["dares"][0]["id"] = "tod-x-01"
    return str(raw["truthOrDare"]["dares"][0]["prompt"])


def _too_few(raw: dict[str, Any]) -> str:
    rows = raw["whoMoreLikelyAfterDark"]["questions"]
    del rows[5:]
    return str(rows[0]["prompt"])


def _too_long(raw: dict[str, Any]) -> str:
    raw["neverHaveIEverAfterDark"]["statements"][0]["prompt"] = "x" * 141
    return "x" * 141


def _short_deck(key: str) -> Callable[[dict[str, Any]], str]:
    """Five of one kind: Truth or Dare's six turns may all pick it, so a sixth is needed."""

    def cut(raw: dict[str, Any]) -> str:
        rows = raw["truthOrDare"][key]
        del rows[5:]
        return str(rows[0]["prompt"])

    return cut


BAD: dict[str, Callable[[dict[str, Any]], str]] = {
    "fewer than six truths": _short_deck("truths"),
    "fewer than six dares": _short_deck("dares"),
    "no likely pack": lambda raw: _drop(raw, "whoMoreLikelyAfterDark"),
    "no truth or dare deck": lambda raw: _drop(raw, "truthOrDare"),
    "duplicate likely id": lambda raw: _duplicate(raw, "whoMoreLikelyAfterDark", "questions"),
    "a dare with a truth's id": _bad_id,
    "fewer cards than rounds": _too_few,
    "a prompt too long": _too_long,
}


@pytest.mark.parametrize("case", tuple(BAD))
def test_a_malformed_after_dark_file_is_refused(tmp_path: Path, case: str) -> None:
    raw = json.loads(PRIVATE_PACKAGE.read_text(encoding="utf-8"))
    refused = BAD[case](raw)
    path = tmp_path / "private_content.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(ValueError, match=r"private_content\.json") as error:
        load_private(path)
    # The error names where, never what: a card's words stay out of logs.
    assert refused not in str(error.value) or refused in PACKS_KEYS


PACKS_KEYS = {"whoMoreLikelyAfterDark", "truthOrDare"}


def test_the_loader_knows_how_many_cards_truth_or_dare_deals() -> None:
    assert TRUTH_OR_DARE_DEAL == truth.TURNS
