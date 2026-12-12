"""Refusing contact details in a Free student's one message, and in what they type in a
Duo's games (``activities.service``) or propose as its name (``duos.names``), which
would otherwise carry them.

A profile's words are held to the same rule on every plan (``profiles.rules``): the
whole campus reads a profile, so a number on it reaches people nobody chose. The rest
of this note is about the Free plan.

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
#: Digits in the whole text, however they're spread out ("98765 then 43210"): a
#: mobile number's worth, outside two years or a date.
DIGITS_IN_ALL = 10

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
    "ig",
)

_PLATFORM = re.compile(rf"\b({'|'.join(PLATFORMS)})\b", re.IGNORECASE)
#: A handle somebody can be found by. Three characters is the shortest handle
#: worth having; "@" alone, or "@ 5pm", is not one, but "@ rahul_99" is.
_HANDLE = re.compile(r"@(?:[a-z0-9._]{3,}|\s?[a-z_][a-z0-9._]{2,})", re.IGNORECASE)
_LINK = re.compile(r"(https?://|www\.|\b[a-z0-9-]+\.(com|in|me|net|org|link|gg)\b)", re.IGNORECASE)
#: What can sit between the digits of one number: anything that isn't a letter or a
#: digit ("98765 43210", "98765, 43210", a dash of any length, an emoji), except a
#: colon, which is how a time is written ("6:30").
_BETWEEN = r"(?:[^\w:]|_)"
#: Every digit with nothing but those between it and the next: one number, as it
#: would be read out.
_NUMBER = re.compile(rf"\d(?:{_BETWEEN}*\d)*")
_YEAR = r"(?:19|20)\d\d"
#: Two years ("2022-2026") or a full date ("14.02.2025"), which have as many digits
#: as a phone number and are what campus is talked about in. Only when they are the
#: whole number: with any other digit joined on, it is counted like the rest.
_YEARS_OR_DATE = re.compile(
    rf"{_YEAR}{_BETWEEN}+{_YEAR}"
    rf"|(?:0?[1-9]|[12]\d|3[01]){_BETWEEN}+(?:0?[1-9]|1[0-2]){_BETWEEN}+{_YEAR}"
)


#: What a reader doesn't see as a character of its own: combining marks (a keycap's
#: box, an accent on a digit), and the invisible ones (the zero-width joiners kept in
#: stored text for Hindi and emoji, variation selectors).
_UNSEEN = frozenset({"Mn", "Me", "Cf"})


def _reading(text: str) -> str:
    """The text as its reader takes it in: compatibility forms folded (a full-width @
    or dot is an @ or a dot), every kind of digit as an ASCII one, and nothing unseen.
    Only for matching; the text is stored as it was written."""
    folded = unicodedata.normalize("NFKC", text)
    digits = "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in folded)
    return "".join(c for c in digits if unicodedata.category(c) not in _UNSEEN)


def _digits(number: str) -> int:
    return sum(c.isdigit() for c in number)


def _has_phone_number(text: str) -> bool:
    numbers = [n for n in _NUMBER.findall(text) if not _YEARS_OR_DATE.fullmatch(n)]
    return any(_digits(n) >= DIGIT_RUN for n in numbers) or (
        sum(map(_digits, numbers)) >= DIGITS_IN_ALL
    )


def contact_details_in(text: str, *, platforms: bool = True) -> str | None:
    """What kind of contact detail this text carries, or None. ``platforms`` False:
    another app's name alone is not one.

    The answer names the kind rather than the characters, so a refusal can say
    something useful without quoting back what the student wrote.
    """
    plain = _reading(text)
    if _has_phone_number(plain):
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
Written = Literal["message", "answer", "name"]
_WHERE: dict[Written | Literal["profile"], str] = {
    "message": "a free message",
    "answer": "a free answer",
    "name": "a Duo name on Free",
    "profile": "your profile",
}
_INSTEAD: dict[Written, str] = {
    "message": "Say hello here — you can swap details once you're talking.",
    "answer": "Take that out and try again.",
    "name": "Pick a name without them.",
}


def contact_refusal(
    text: str, written: Written | Literal["profile"], *, platforms: bool = True
) -> str | None:
    """Why ``text`` can't go where it's being written, in a sentence; None when it can."""
    found = contact_details_in(text, platforms=platforms)
    return None if found is None else f"{_REFUSED[found]} can't go in {_WHERE[written]}."


def refuse_contact_details(text: str, written: Written, *, platforms: bool = True) -> None:
    """422 ``contact_details_refused`` when ``text`` carries a contact detail, worded
    for what was being written. The caller decides whether the writer's plan holds
    them to this."""
    refusal = contact_refusal(text, written, platforms=platforms)
    if refusal is not None:
        raise unprocessable(
            "contact_details_refused",
            refusal,
            fields={"text": "contact_details"},
            detail=_INSTEAD[written],
        )
