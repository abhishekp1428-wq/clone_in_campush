"""Server-side answer rules for onboarding and Edit profile.

Every value is cleaned the way the app cleans it (control characters dropped,
spaces collapsed) and then checked. Problems are collected per field and
reported together as one 422 ``profile_invalid`` with ``fields``.

Whatever another student can read (name, username, city, campus location, the
intention in their own words, the four lists, prompts and bio) also carries no
contact details, on every plan: the whole campus reads a profile. ``saved`` is
what's on the profile already (``service``): those words stay as they are, so only
new ones are checked. Each field is read on its own, and then the whole profile as one
text (``check_read_together``), so half a number in the bio and half in a prompt is
still a number.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone

from app.core.errors import AppError, unprocessable
from app.core.text import mixes_lookalike_scripts, strip_invisible
from app.db.enums import Identity, SelectionCategory
from app.modules.chat.contact import contact_kinds_in, contact_refusal
from app.modules.profiles.catalog import (
    CAMPUS_LOCATION_OPTIONS,
    INTENT_IDS,
    PROMPT_BANK,
    RED_FLAG_IDS,
    RESERVED_USERNAMES,
    SELECTIONS,
    Limits,
)

# Ages are counted on the calendar of the campus (India, no daylight saving).
CAMPUS_TZ = timezone(timedelta(hours=5, minutes=30))
USERNAME_PATTERN = re.compile(r"^[a-z][a-z0-9._]*[a-z0-9]$")
SEMESTER_PATTERN = re.compile(r"^Semester ([1-9]|10)$")


def today_on_campus() -> date:
    return datetime.now(UTC).astimezone(CAMPUS_TZ).date()


def clean_text(value: str) -> str:
    """Control and invisible characters dropped, whitespace runs collapsed,
    trimmed (``cleanCustomAnswer``)."""
    visible = strip_invisible(value)
    without_controls = "".join(ch for ch in visible if unicodedata.category(ch) != "Cc")
    return re.sub(r"\s+", " ", without_controls).strip()


def age_on(birth_date: date, today: date) -> int:
    return (
        today.year
        - birth_date.year
        - ((today.month, today.day) < (birth_date.month, birth_date.day))
    )


@dataclass
class Problems:
    """Collects field problems; ``raise_if_any`` turns them into one 422."""

    fields: dict[str, str] = field(default_factory=dict)

    def add(self, name: str, problem: str) -> None:
        self.fields.setdefault(name, problem)

    def raise_if_any(self) -> None:
        if self.fields:
            raise invalid(self.fields)


def invalid(fields: dict[str, str]) -> AppError:
    return unprocessable("profile_invalid", "Some answers need another look.", fields=fields)


#: A username can't hold an @, a slash or a space, and its dot joins a name, not a site
#: (``ajay.in`` is a student): only a number is a contact detail in one.
_NOT_IN_A_USERNAME = frozenset({"handle", "platform", "link"})


def _check_contact(
    words: Iterable[str],
    name: str,
    problems: Problems,
    saved: Collection[str],
    allowed: Collection[str] = (),
) -> None:
    """No contact details in the new words of one field, read together."""
    refusal = contact_refusal(
        "\n".join(w for w in words if w not in saved), "profile", allowed=allowed
    )
    if refusal:
        problems.add(name, refusal)


# --- single values ----------------------------------------------------------------------


def check_name(value: str, problems: Problems, saved: Collection[str] = ()) -> str:
    name = clean_text(value)
    allowed = all(
        ch.isalpha() or ch.isdigit() or ch in " .'-" for ch in name
    )  # letters and digits of any script, spaces, . ' -
    if not Limits.NAME_MIN <= len(name) <= Limits.NAME_MAX or not allowed:
        problems.add("name", f"Use {Limits.NAME_MIN} to {Limits.NAME_MAX} letters.")
    elif mixes_lookalike_scripts(name):
        # Latin letters with Cyrillic or Greek ones that look the same is how a
        # name is made to pass for someone else's (SEC-023).
        problems.add("name", "Write your name in one alphabet.")
    _check_contact([name], "name", problems, saved)
    return name


def username_problem(value: str) -> str | None:
    if not Limits.USERNAME_MIN <= len(value) <= Limits.USERNAME_MAX:
        return f"Use {Limits.USERNAME_MIN} to {Limits.USERNAME_MAX} characters."
    if not USERNAME_PATTERN.match(value) or re.search(r"[._]{2}", value):
        return "Letters, numbers, . and _ only; start with a letter."
    if value in RESERVED_USERNAMES:
        return "That username is reserved."
    return None


def check_username(value: str, problems: Problems, saved: Collection[str] = ()) -> str:
    username = value.strip().lower()
    problem = username_problem(username)
    if problem:
        problems.add("username", problem)
    _check_contact([username], "username", problems, saved, allowed=_NOT_IN_A_USERNAME)
    return username


def check_birth_date(value: date, problems: Problems) -> date:
    today = today_on_campus()
    if value > today:
        problems.add("birthDate", "That date is in the future.")
        return value
    age = age_on(value, today)
    if age < Limits.MIN_AGE:
        problems.add("birthDate", f"You need to be {Limits.MIN_AGE} or older to join.")
    elif age > Limits.MAX_AGE:
        problems.add("birthDate", "Check the year.")
    return value


def check_identity(identity: Identity, self_description: str, problems: Problems) -> str | None:
    if identity is not Identity.SELF_DESCRIBE:
        return None
    words = clean_text(self_description)
    if not Limits.SELF_DESCRIPTION_MIN <= len(words) <= Limits.SELF_DESCRIPTION_MAX:
        problems.add(
            "selfDescription",
            f"Describe it in {Limits.SELF_DESCRIPTION_MIN} to "
            f"{Limits.SELF_DESCRIPTION_MAX} characters.",
        )
    return words


def check_option_or_own(
    value: str, options: tuple[str, ...], name: str, problems: Problems, *, required: bool = True
) -> str:
    """One of ``options`` (any case), or the student's own words (≤ CUSTOM_OPTION)."""
    answer = clean_text(value)
    if not answer:
        if required:
            problems.add(name, "Choose one.")
        return ""
    for option in options:
        if option.lower() == answer.lower():
            return option
    if len(answer) > Limits.CUSTOM_OPTION:
        problems.add(name, f"Keep it under {Limits.CUSTOM_OPTION} characters.")
    return answer


def check_campus_location(value: str, problems: Problems, saved: Collection[str] = ()) -> str:
    location = check_option_or_own(
        value, CAMPUS_LOCATION_OPTIONS, "campusLocation", problems, required=False
    )
    _check_contact([location], "campusLocation", problems, saved)
    return location


def check_semester(value: str, problems: Problems) -> str:
    semester = clean_text(value)
    if not SEMESTER_PATTERN.match(semester):
        problems.add("semester", "Choose your semester.")
    return semester


def check_graduation_year(value: str, problems: Problems) -> str:
    year = value.strip()
    current = today_on_campus().year
    if not year.isdigit() or not current - 1 <= int(year) <= current + 8:
        problems.add("graduationYear", "Choose the year you'll graduate.")
    return year


def check_city(value: str, problems: Problems, saved: Collection[str] = ()) -> str:
    city = clean_text(value)
    if not Limits.CITY_MIN <= len(city) <= Limits.CITY_MAX or not all(
        ch.isalpha() or ch in " .'-" for ch in city
    ):
        problems.add("city", "Enter your city.")
    _check_contact([city], "city", problems, saved)
    return city


def check_intent(
    intention: str, custom: str, problems: Problems, saved: Collection[str] = ()
) -> tuple[str | None, str | None]:
    """→ (intent id, own words). Exactly one is set."""
    if intention in INTENT_IDS:
        return intention, None
    if intention == "custom":
        words = clean_text(custom)
        if not words:
            problems.add("customIntention", "Tell us a little more.")
        elif len(words) > Limits.CUSTOM_INTENT:
            problems.add("customIntention", f"Keep it under {Limits.CUSTOM_INTENT} characters.")
        _check_contact([words], "customIntention", problems, saved)
        return None, words
    problems.add("intention", "Choose what brings you here.")
    return None, None


def check_bio(value: str, problems: Problems, saved: Collection[str] = ()) -> str:
    bio = clean_text(value)
    if not Limits.BIO_MIN <= len(bio) <= Limits.BIO_MAX:
        problems.add("bio", f"Write {Limits.BIO_MIN} to {Limits.BIO_MAX} characters.")
    _check_contact([bio], "bio", problems, saved)
    return bio


# --- lists ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Selection:
    value: str
    is_custom: bool


FIELD_OF: dict[SelectionCategory, str] = {
    SelectionCategory.INTEREST: "interests",
    SelectionCategory.VIBE: "vibes",
    SelectionCategory.RHYTHM: "campusRhythm",
    SelectionCategory.HANGOUT: "firstHangout",
}


def check_selections(
    category: SelectionCategory,
    values: list[str],
    problems: Problems,
    saved: Collection[str] = (),
) -> list[Selection]:
    options, minimum, maximum = SELECTIONS[category]
    name = FIELD_OF[category]
    chosen: list[Selection] = []
    seen: set[str] = set()
    for raw in values:
        value = check_option_or_own(raw, options, name, problems)
        if not value or value.lower() in seen:
            continue
        seen.add(value.lower())
        chosen.append(Selection(value=value, is_custom=value not in options))
    if not minimum <= len(chosen) <= maximum:
        problems.add(
            name, f"Pick {minimum} to {maximum}." if minimum > 1 else f"Pick up to {maximum}."
        )
    _check_contact((item.value for item in chosen if item.is_custom), name, problems, saved)
    return chosen


@dataclass(frozen=True)
class PromptAnswer:
    question: str
    answer: str
    is_custom: bool


def to_prompt_question(value: str) -> str:
    """Written prompts read like the built-in ones, which trail off with "…"."""
    return value if re.search(r"[.?!…:]$", value) else f"{value}…"


def check_prompts(
    prompts: list[tuple[str, str]],
    problems: Problems,
    saved: Collection[str] = (),
    *,
    minimum: int,
) -> list[PromptAnswer]:
    checked: list[PromptAnswer] = []
    questions: set[str] = set()
    for index, (raw_question, raw_answer) in enumerate(prompts):
        name = f"prompts.{index}"
        question = clean_text(raw_question)
        answer = clean_text(raw_answer)
        is_custom = question not in PROMPT_BANK
        if is_custom:
            if not question:
                problems.add(name, "Choose a prompt.")
            elif len(question) > Limits.CUSTOM_PROMPT:
                problems.add(name, f"Keep the prompt under {Limits.CUSTOM_PROMPT} characters.")
            question = to_prompt_question(question)
        if not Limits.PROMPT_ANSWER_MIN <= len(answer) <= Limits.PROMPT_ANSWER_MAX:
            problems.add(
                name,
                f"Answer in {Limits.PROMPT_ANSWER_MIN} to {Limits.PROMPT_ANSWER_MAX} characters.",
            )
        if question.lower() in questions:
            problems.add(name, "Pick a different prompt.")
        questions.add(question.lower())
        _check_contact([question, answer] if is_custom else [answer], name, problems, saved)
        checked.append(PromptAnswer(question=question, answer=answer, is_custom=is_custom))
    if not minimum <= len(checked) <= Limits.PROMPTS_MAX:
        problems.add("prompts", f"Answer {minimum} to {Limits.PROMPTS_MAX} prompts.")
    return checked


@dataclass(frozen=True)
class RedFlags:
    ids: list[str]
    custom: str | None


def check_red_flags(ids: list[str], custom: str, problems: Problems) -> RedFlags:
    unique: list[str] = []
    for red_flag in ids:
        if red_flag not in RED_FLAG_IDS:
            problems.add("redFlags", "Unknown red flag.")
        elif red_flag not in unique:
            unique.append(red_flag)
    words = clean_text(custom) or None
    if words and len(words) > Limits.CUSTOM_RED_FLAG:
        problems.add("customRedFlag", f"Keep it under {Limits.CUSTOM_RED_FLAG} characters.")
    count = len(unique) + (1 if words else 0)
    if not Limits.RED_FLAGS_MIN <= count <= Limits.RED_FLAGS_MAX:
        problems.add("redFlags", f"Pick {Limits.RED_FLAGS_MIN} to {Limits.RED_FLAGS_MAX}.")
    return RedFlags(ids=unique, custom=words)


# --- the whole profile, read as one text ---------------------------------------------------

#: What was typed in every field another student reads, under the key a refusal is shown
#: on, in the order the profile page reads them.
PublicWords = dict[str, list[str]]

#: How the lists follow the intention on the profile page.
_LISTS_IN_ORDER = (
    SelectionCategory.HANGOUT,
    SelectionCategory.INTEREST,
    SelectionCategory.VIBE,
    SelectionCategory.RHYTHM,
)


def public_words(
    *,
    name: str,
    username: str,
    city: str,
    campus_location: str | None,
    intent_custom: str | None,
    bio: str,
    selections: Mapping[SelectionCategory, Sequence[Selection]],
    prompts: Sequence[PromptAnswer],
) -> PublicWords:
    """The typed words of a profile, field by field. A built-in option or question is
    the app's, not theirs, so only their own are here."""
    words: PublicWords = {
        "name": [name],
        "username": [username],
        "city": [city],
        "campusLocation": [campus_location or ""],
        "bio": [bio],
    }
    for index, prompt in enumerate(prompts):
        words[f"prompts.{index}"] = (
            [prompt.question, prompt.answer] if prompt.is_custom else [prompt.answer]
        )
    words["customIntention"] = [intent_custom or ""]
    for category in _LISTS_IN_ORDER:
        words[FIELD_OF[category]] = [
            item.value for item in selections.get(category, ()) if item.is_custom
        ]
    return words


def typed_words(words: PublicWords) -> frozenset[str]:
    return frozenset(word for field_words in words.values() for word in field_words)


def _as_read(key: str, word: str) -> str:
    """A field's word as it joins the profile's one text: a username only by its digits
    (``_NOT_IN_A_USERNAME``), so half a number in it still meets the other half."""
    return re.sub(r"\D+", " ", word) if key == "username" else word


def check_read_together(before: PublicWords, after: PublicWords, problems: Problems) -> None:
    """The profile's words, with the change made, read as one text.

    Each field passing alone isn't enough: "98765" in the bio and "43210" in a prompt
    is a phone number to whoever reads down the page. It is read in the order the page
    shows it, and the other way round (a number starts with its first half), and
    refused when it holds a kind of contact detail that the saved profile didn't, or
    when the new words alone do. A profile that already holds a number can still change
    its city. The message lands on the changed field that completes the detail, never
    on one that wasn't touched.
    """
    saved = typed_words(before)
    for backwards in (False, True):
        order = slice(None, None, -1 if backwards else 1)
        held = contact_kinds_in(
            "\n".join(
                _as_read(key, w) for key, words in list(before.items())[order] for w in words
            ),
            across_fields=True,
        )
        read: list[str] = []
        fresh: list[str] = []
        changed: str | None = None
        for key, words in list(after.items())[order]:
            read.extend(_as_read(key, word) for word in words)
            if new := [word for word in words if word not in saved]:
                fresh.extend(_as_read(key, word) for word in new)
                changed = key
            refusal = contact_refusal(
                "\n".join(fresh), "profile", across_fields=True
            ) or contact_refusal("\n".join(read), "profile", allowed=held, across_fields=True)
            if refusal and changed:
                problems.add(changed, refusal)
                return
