"""Validation and normalization rules for confessions (Phase 17).

Parity with frontend/src/lib/confessions.ts:
- 10 to 280 characters after cleaning.
- No @handles, email addresses, or phone numbers.
"""

from __future__ import annotations

import re
import unicodedata

CONFESSION_MIN_LENGTH = 10
CONFESSION_MAX_LENGTH = 280

# Parity with frontend/src/lib/confessions.ts:
# [/@[a-z0-9._]{2,}/i, /\S+@\S+\.\S+/, /(?:\d[\s-]?){10}/]
IDENTIFYING_PATTERNS = [
    re.compile(r"@[a-zA-Z0-9._]{2,}"),
    re.compile(r"\S+@\S+\.\S+"),
    re.compile(r"(?:\d[\s-]?){10}"),
]


def clean_confession_text(text: str) -> str:
    """Tidies confession text: drops control characters, normalizes whitespace runs, and trims."""
    # Drop control characters (Cc category) except standard spaces
    no_control = "".join(ch for ch in text if unicodedata.category(ch) != "Cc")
    # Collapse multiple whitespace characters into single space and trim
    return re.sub(r"\s+", " ", no_control).strip()


def validate_confession_text(text: str) -> tuple[str, str | None]:
    """Validates confession text against product rules.

    Returns (cleaned_text, error_message_or_none).
    """
    cleaned = clean_confession_text(text)
    if len(cleaned) < CONFESSION_MIN_LENGTH:
        return cleaned, f"Confession must be at least {CONFESSION_MIN_LENGTH} characters."
    if len(cleaned) > CONFESSION_MAX_LENGTH:
        return cleaned, f"Confession must be at most {CONFESSION_MAX_LENGTH} characters."
    for pattern in IDENTIFYING_PATTERNS:
        if pattern.search(cleaned):
            return (
                cleaned,
                "Leave out @handles and contact details. "
                "Confessions are about you, not anyone else.",
            )
    return cleaned, None
