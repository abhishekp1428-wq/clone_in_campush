"""Refusing contact details in a Free student's one message, and in what they type in a
Duo's games (``activities.service``), which would otherwise carry them.

Free gives one message. At the app's full length that is not a conversation
opener, it is one free delivery of a phone number: the student writes their
Instagram handle, the pair leave for WhatsApp, and the app has given away the
only thing it had to sell before anybody paid for it.

A length limit alone does not stop this — ``9876543210`` is ten characters —
so the length limit and this go together, and both apply only where the plan
says so. Someone who has paid for the conversation is not policed: they bought
it, and reading their words to decide whether they may say "insta" is both
hostile and beside the point.

What this is *not*: moderation. It makes no judgement about anybody, nothing
is recorded, and the student is told plainly what happened and what to do
instead. It is a paywall holding its shape, not a filter on what students may
say to each other.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Literal

from app.core.errors import unprocessable

#: Digits in one number, whatever people put between them.
#: Seven is below every Indian mobile number (ten) and above a room number, a
#: time, a year or a bus route, which is the kind of number a first message
#: actually contains.
DIGIT_RUN = 7

#: Where a conversation goes to stop being ours. Matched as whole words, so
#: "snapped", "instant" and "telegraph" are left alone.
PLATFORMS = (
    "insta",
    "instagram",
    "snap",
    "snapchat",
    "whatsapp",
    "whatsap",
    "wtsp",
    "telegram",
    "discord",
)

_PLATFORM = re.compile(rf"\b({'|'.join(PLATFORMS)})\b", re.IGNORECASE)
#: A handle somebody can be found by. Three characters is the shortest handle
#: worth having; "@" alone, or "@ 5pm", is not one.
_HANDLE = re.compile(r"@[a-z0-9._]{3,}", re.IGNORECASE)
_LINK = re.compile(r"(https?://|www\.|\b[a-z0-9-]+\.(com|in|me|net|org|link|gg)\b)", re.IGNORECASE)
#: What people put between the digits of a number they are dictating. Slashes
#: and colons are deliberately absent: dates and times use them far more often
#: than phone numbers do, and "16/11/2026" is not an address book.
_BETWEEN = r"[\s.\-()+_]"
#: Every digit with nothing but those between it and the next: one number, as it
#: would be read out. "98765 43210" and "9876-543-210" are each one of these.
_NUMBER = re.compile(rf"\d(?:{_BETWEEN}*\d)*")
_YEAR = r"(?:19|20)\d\d"
#: Two years ("2022-2026") or a full date ("14.02.2025"), which have as many digits
#: as a phone number and are what campus is talked about in. Only when they are the
#: whole number: with any other digit joined on, it is counted like the rest.
_YEARS_OR_DATE = re.compile(
    rf"{_YEAR}{_BETWEEN}+{_YEAR}"
    rf"|(?:0?[1-9]|[12]\d|3[01]){_BETWEEN}+(?:0?[1-9]|1[0-2]){_BETWEEN}+{_YEAR}"
)


def _as_ascii_digits(text: str) -> str:
    """Devanagari, Arabic-Indic and full-width digits as the numbers they are."""
    return "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in text)


def _is_phone_number(number: str) -> bool:
    return sum(c.isdigit() for c in number) >= DIGIT_RUN and not _YEARS_OR_DATE.fullmatch(number)


def contact_details_in(text: str, *, platforms: bool = True) -> str | None:
    """What kind of contact detail this text carries, or None. ``platforms`` False:
    another app's name alone is not one.

    The answer names the kind rather than the characters, so a refusal can say
    something useful without quoting back what the student wrote.
    """
    plain = _as_ascii_digits(text)
    if any(_is_phone_number(number) for number in _NUMBER.findall(plain)):
        return "number"
    if _HANDLE.search(plain):
        return "handle"
    if platforms and _PLATFORM.search(plain):
        return "platform"
    if _LINK.search(plain):
        return "link"
    return None


#: What the student is told: what can't go in, and what to do instead, because the
#: point is to keep the conversation here, not to tell somebody off.
_REFUSED = {
    "number": "Phone numbers",
    "handle": "Usernames",
    "platform": "Other apps",
    "link": "Links",
}
_INSTEAD = {
    "message": "Say hello here — you can swap details once you're talking.",
    "answer": "Take that out and try again.",
}


def refuse_contact_details(
    text: str, noun: Literal["message", "answer"], *, platforms: bool = True
) -> None:
    """422 ``contact_details_refused`` when ``text`` carries a contact detail, worded
    for what was being written (``noun``). The caller decides whether the writer's plan
    holds them to this."""
    found = contact_details_in(text, platforms=platforms)
    if found is not None:
        raise unprocessable(
            "contact_details_refused",
            f"{_REFUSED[found]} can't go in a free {noun}.",
            fields={"text": "contact_details"},
            detail=_INSTEAD[noun],
        )
