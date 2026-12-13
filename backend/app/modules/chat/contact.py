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

What counts as a contact detail is what a reader would take for one, and no more,
because the same rule reads a whole campus's bios (``profiles.rules``) and an ordinary
sentence is full of numbers:

- A number: seven digits or more with only spaces, dots, dashes, brackets, "+" or "_"
  between them, or ten digits from a 6 to 9 in the text with anything between them
  ("98765 then 43210"). A date, two years or a year ("14.02.2025", "2023-2027") or a
  time are not a number, so "Batch 2023-2027, 5'10" is a bio, but only where they stand
  alone: with a digit joined to them by a comma or a space ("98, 2022, 1234", "9,
  9:29, 583699") they are part of one. Several fields read together (a profile) add
  up only numbers of three digits or more that begin where a number is written.
- A handle: an "@" with three characters after it, or with a space after it and a name
  that has a digit or an underscore ("@ rahul_99", not "@ the canteen").
- An app: a platform's name as a whole word ("insta", "whatsapp", "ig"), and "snap"
  where it reads as the app ("snap me", "snap:", "on snap", "snap is", "snap rahul_99")
  and not as a word ("snap judgements").
- A link.

Everything is read in its reading form (``_reading``): the way it looks to a reader,
with look-alike and invisible characters folded away.

What this is *not*: moderation. It makes no judgement about anybody, nothing
is recorded, and the student is told plainly what happened and what to do
instead. It is a paywall holding its shape, not a filter on what students may
say to each other.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Collection, Iterator
from typing import Literal

from app.core.errors import unprocessable

#: Digits in one number, with only the separators a number is dictated with between
#: them. Seven is below every Indian mobile number (ten) and above a room number, a
#: time, a year or a bus route, which is the kind of number a first message
#: actually contains.
DIGIT_RUN = 7

#: Where a conversation goes to stop being ours. Matched as whole words, so
#: "snapped", "instant" and "telegraph" are left alone. "snap" is below.
PLATFORMS = (
    "insta",
    "instagram",
    "snapchat",
    "whatsapp",
    "whatsap",
    "wtsp",
    "telegram",
    "discord",
    "ig",
)

_PLATFORM = re.compile(rf"\b({'|'.join(PLATFORMS)})\b", re.IGNORECASE)
#: "snap" is also a word ("snap judgements", "a snap decision"), so by itself it is
#: not the app. It is where it reads as one: "snap me", "snap:", "snap - rahul", "on
#: snap", "snap is", "snap id", or with a handle after it ("snap rahul_99").
_SNAP = re.compile(
    r"\bon\s+snap\b"
    r"|\bsnap(?:\s*:|\s+[-\u2013\u2014]|\s+(?:me|is|id)\b|\s+[a-z][a-z0-9._]*[\d_])",
    re.IGNORECASE,
)
#: A handle somebody can be found by. Three characters is the shortest handle
#: worth having; "@" alone, or "@ 5pm", is not one. With a space after the "@" it is
#: only when the name has a digit or an underscore, as "@ rahul_99" does and "meet
#: me @ the canteen" doesn't.
_HANDLE = re.compile(r"@(?:[a-z0-9._]{3,}|\s+[a-z_][a-z0-9._]+[\d_])", re.IGNORECASE)
_LINK = re.compile(r"(https?://|www\.|\b[a-z0-9-]+\.(com|in|me|net|org|link|gg)\b)", re.IGNORECASE)
#: What can sit between the digits of one number, when it is dictated as a number:
#: spaces, dots, dashes, brackets, "+" and "_". Not a comma, a slash, a colon or a
#: word, which a date, a time or a list uses far more often than a phone number.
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
#: Where an Indian mobile number could begin: ten digits, the first of them 6 to 9.
_MOBILE_AT = re.compile(r"(?=[6-9]\d{9})")
_TIME = r"\d{1,2}:\d\d"
#: What no number in a text is a phone number's: a time ("6:30") or a range of them, a
#: year or two, or a day, month and year with a few characters between them
#: ("16/11/2026"). They are taken out before the text's digits are read as one run, so a
#: bio's "2027" and "5'11" don't add up to one, but only where they stand alone (see
#: ``_mobile_in``).
_NOT_A_NUMBER = re.compile(
    rf"(?<![\d:])(?:(?:0?[1-9]|[12]\d|3[01])[^\w:]{{1,3}}(?:0?[1-9]|1[0-2])[^\w:]{{1,3}}{_YEAR}"
    rf"|{_TIME}(?:\s?[-\u2013\u2014]\s?{_TIME})?"
    rf"|{_YEAR}(?:{_BETWEEN}+{_YEAR})?)(?![\d:])"
)
#: A group of one or two digits ("5'11", "20 yo", "Hostel 4"): in several fields read
#: together it adds nothing, however many of them there are.
_SMALL_GROUP = re.compile(r"(?<!\d)\d{1,2}(?!\d)")
#: Each time, year or date, and each other run of digits, in the order they're written.
_DIGITS_AND_DATES = re.compile(rf"(?P<date>{_NOT_A_NUMBER.pattern})|(?P<run>\d+)")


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


def _digit_beside(text: str, start: int, end: int) -> bool:
    """Whether a digit is next to ``text[start:end]``, with only separators (anything
    that isn't a letter or a digit, a comma and a space included) between."""
    before = start
    while before > 0 and not text[before - 1].isalnum():
        before -= 1
    after = end
    while after < len(text) and not text[after].isalnum():
        after += 1
    return (before > 0 and text[before - 1].isdigit()) or (
        after < len(text) and text[after].isdigit()
    )


def _mobile_in(text: str, across_fields: bool) -> bool:
    """Whether the text's digits, run together, hold a mobile number's ten.

    A time, year or date that stands alone is taken out first, but one with a digit
    joined to it ("98, 7:65, 43210", "98, 2022, 1234") is part of the number, so it
    stays, and the ten digits take all of it or none of it. With ``across_fields``, the
    ten digits begin where a number is written from the start."""
    digits: list[str] = []
    begins: set[int] = set()
    inside: set[int] = set()
    for found in _DIGITS_AND_DATES.finditer(text):
        if found.lastgroup == "date" and not _digit_beside(text, *found.span()):
            continue
        run = re.sub(r"\D", "", found.group())
        begins.add(len(digits))
        if found.lastgroup == "date":
            inside.update(range(len(digits) + 1, len(digits) + len(run)))
        digits.extend(run)
    return any(
        start not in inside and start + 10 not in inside and (start in begins or not across_fields)
        for start in (found.start() for found in _MOBILE_AT.finditer("".join(digits)))
    )


def _has_phone_number(text: str, across_fields: bool) -> bool:
    """A number written as one (seven digits or more, a year or a date aside), or a
    mobile number's ten digits in the text whatever is written between them: "98765
    then 43210", "98765, 43210", a dash of any length.

    ``across_fields``: the text is several fields read together, where small numbers
    that have nothing to do with each other would add up to ten digits. A group of one
    or two digits counts for nothing, and the ten digits have to begin where a number
    is written from the start."""
    if across_fields:
        text = _SMALL_GROUP.sub(" ", text)
    return any(
        _digits(n) >= DIGIT_RUN and not _YEARS_OR_DATE.fullmatch(n) for n in _NUMBER.findall(text)
    ) or _mobile_in(text, across_fields)


def _kinds(plain: str, platforms: bool, across_fields: bool) -> Iterator[str]:
    """The kinds of contact detail in text already in its reading form, in the order
    a refusal names them."""
    if _has_phone_number(plain, across_fields):
        yield "number"
    if _HANDLE.search(plain):
        yield "handle"
    if platforms and (_PLATFORM.search(plain) or _SNAP.search(plain)):
        yield "platform"
    if _LINK.search(plain):
        yield "link"


def contact_details_in(
    text: str,
    *,
    platforms: bool = True,
    allowed: Collection[str] = (),
    across_fields: bool = False,
) -> str | None:
    """What kind of contact detail this text carries, or None. ``platforms`` False:
    another app's name alone is not one. ``allowed``: kinds that don't count, because
    where the text is going already holds them (a profile saved with a number).
    ``across_fields``: the text is several fields read as one (``_has_phone_number``).

    The answer names the kind rather than the characters, so a refusal can say
    something useful without quoting back what the student wrote.
    """
    kinds = _kinds(_reading(text), platforms, across_fields)
    return next((kind for kind in kinds if kind not in allowed), None)


def contact_kinds_in(text: str, *, across_fields: bool = False) -> frozenset[str]:
    """Every kind of contact detail this text carries."""
    return frozenset(_kinds(_reading(text), True, across_fields))


#: What the student is told: what can't go in, and what to do instead, because the
#: point is to keep the conversation here, not to tell somebody off.
_REFUSED = {
    "number": "Phone numbers",
    "handle": "Usernames",
    "platform": "Other apps",
    "link": "Links",
}
Written = Literal["message", "answer", "name", "post"]
_WHERE: dict[Written | Literal["profile"], str] = {
    "message": "a free message",
    "answer": "a free answer",
    "name": "a Duo name",
    "post": "a Campus post",
    "profile": "your profile",
}
_INSTEAD: dict[Written, str] = {
    "message": "Say hello here — you can swap details once you're talking.",
    "answer": "Take that out and try again.",
    "name": "Pick a name without them.",
    "post": "Take that out and try again.",
}


def contact_refusal(
    text: str,
    written: Written | Literal["profile"],
    *,
    platforms: bool = True,
    allowed: Collection[str] = (),
    across_fields: bool = False,
) -> str | None:
    """Why ``text`` can't go where it's being written, in a sentence; None when it can."""
    found = contact_details_in(
        text, platforms=platforms, allowed=allowed, across_fields=across_fields
    )
    return None if found is None else f"{_REFUSED[found]} can't go in {_WHERE[written]}."


def refuse_contact_details(
    text: str, written: Written, *, platforms: bool = True, field: str = "text"
) -> None:
    """422 ``contact_details_refused`` when ``text`` carries a contact detail, worded
    for what was being written, on the request's ``field``. The caller decides whether
    the writer's plan holds them to this."""
    refusal = contact_refusal(text, written, platforms=platforms)
    if refusal is not None:
        raise unprocessable(
            "contact_details_refused",
            refusal,
            fields={field: "contact_details"},
            detail=_INSTEAD[written],
        )
