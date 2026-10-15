"""Tests for confessions rules and validation (Phase 17).

Parity with frontend/src/lib/confessions.test.ts:
- 10-280 characters after cleaning.
- No @handles, email addresses, or phone numbers.
"""

from __future__ import annotations

import pytest

from app.modules.confessions.rules import clean_confession_text, validate_confession_text


def test_clean_confession_text_collapses_whitespace_and_drops_controls() -> None:
    raw = "  Hello \t\t world  \x00\x1f \n  this is   a   confession.  "
    cleaned = clean_confession_text(raw)
    assert cleaned == "Hello world this is a confession."


def test_confession_under_minimum_length_is_rejected() -> None:
    short_text = "Too short"
    _, err = validate_confession_text(short_text)
    assert err is not None
    assert "at least 10" in err


def test_confession_over_maximum_length_is_rejected() -> None:
    long_text = "a" * 281
    _, err = validate_confession_text(long_text)
    assert err is not None
    assert "at most 280" in err


def test_valid_confession_passes() -> None:
    valid_text = "I still listen to the songs you showed me in first year."
    cleaned, err = validate_confession_text(valid_text)
    assert err is None
    assert cleaned == valid_text


@pytest.mark.parametrize(
    "text",
    [
        "Hey @johndoe why did you say that yesterday?",
        "Email me at secret_admirer@campus.edu please",
        "Call me maybe 9876543210 tonight",
        "My number is 987 654 3210 call me",
        "Reach me at 987-654-3210 anytime",
    ],
)
def test_identifying_content_is_rejected(text: str) -> None:
    _, err = validate_confession_text(text)
    assert err is not None
    assert "Leave out @handles and contact details" in err
