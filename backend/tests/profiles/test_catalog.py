"""The server's answer catalogue is the app's (frontend/src/config/onboarding.ts)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.modules.profiles import catalog

CONFIG = Path(__file__).resolve().parents[3] / "frontend" / "src" / "config" / "onboarding.ts"


def _array(name: str) -> tuple[str, ...]:
    """The string literals of ``export const NAME = [ ... ]`` (or ``: readonly X[] = [``)."""
    source = CONFIG.read_text(encoding="utf-8")
    match = re.search(rf"export const {name}\b[^=]*=\s*\[(.*?)\]", source, re.S)
    assert match, f"{name} not found in onboarding.ts"
    return tuple(re.findall(r'"((?:[^"\\]|\\.)*)"', match.group(1)))


@pytest.mark.parametrize(
    ("frontend", "backend"),
    [
        ("ONBOARDING_INTERESTS", catalog.INTEREST_OPTIONS),
        ("ONBOARDING_VIBES", catalog.VIBE_OPTIONS),
        ("CAMPUS_RHYTHMS", catalog.RHYTHM_OPTIONS),
        ("HANGOUTS", catalog.HANGOUT_OPTIONS),
        ("PROGRAMS", catalog.PROGRAM_OPTIONS),
        ("YEARS", catalog.YEAR_OPTIONS),
        ("CAMPUS_LOCATIONS", catalog.CAMPUS_LOCATION_OPTIONS),
        ("INTENT_ORDER", catalog.INTENT_IDS),
        ("RED_FLAG_ORDER", catalog.RED_FLAG_IDS),
        ("PROMPT_SET_1", catalog.PROMPT_SET_1),
        ("PROMPT_SET_2", catalog.PROMPT_SET_2),
    ],
)
def test_catalogue_matches_the_app(frontend: str, backend: tuple[str, ...]) -> None:
    assert _array(frontend) == backend


def test_intent_labels_match_the_app() -> None:
    source = CONFIG.read_text(encoding="utf-8")
    block = source[source.index("const INTENT_COPY") : source.index("export const INTENTS")]
    labels = dict(re.findall(r'(\w+): \{\s*label: "([^"]+)"', block))
    assert labels == catalog.INTENT_LABELS
    assert tuple(catalog.INTENT_LABELS) == catalog.INTENT_IDS


def test_limits_match_the_app() -> None:
    source = CONFIG.read_text(encoding="utf-8")
    expected = {
        "selfDescription": catalog.Limits.SELF_DESCRIPTION_MAX,
        "promptAnswer": catalog.Limits.PROMPT_ANSWER_MAX,
        "bio": catalog.Limits.BIO_MAX,
        "customOption": catalog.Limits.CUSTOM_OPTION,
        "customIntent": catalog.Limits.CUSTOM_INTENT,
        "customRedFlag": catalog.Limits.CUSTOM_RED_FLAG,
        "customPrompt": catalog.Limits.CUSTOM_PROMPT,
        "city": catalog.Limits.CITY_MAX,
    }
    for key, value in expected.items():
        assert re.search(rf"\b{key}: {value},", source), key
    assert "RED_FLAG_LIMITS = { min: 1, max: 5 }" in source
    for step, (_options, minimum, maximum) in zip(
        ("interests", "vibes", "rhythm", "hangout"), catalog.SELECTIONS.values(), strict=True
    ):
        block = re.search(rf"{step}: \{{.*?min: (\d+),\s*max: (\d+),", source, re.S)
        assert block, step
        assert (int(block.group(1)), int(block.group(2))) == (minimum, maximum)
