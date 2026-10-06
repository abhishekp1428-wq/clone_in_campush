"""The answer catalogue for onboarding and Edit profile.

The same lists as ``frontend/src/config/onboarding.ts`` (a test compares them),
so the server accepts exactly what the app offers, plus the student's own
words where the app lets them "add their own".
"""

from __future__ import annotations

from typing import Final

from app.db.enums import SelectionCategory

INTEREST_OPTIONS: Final = (
    "Music", "Travel", "Fitness", "Movies", "Gaming", "Books", "Food", "Photography",
    "Technology", "Startups", "Art", "Fashion", "Cricket", "Football", "Coffee", "Cooking",
    "Anime", "Dance", "Design", "Coding", "Entrepreneurship", "Hiking", "Music production",
    "Theatre", "Nature",
)  # fmt: skip
VIBE_OPTIONS: Final = (
    "Calm", "Curious", "Funny", "Adventurous", "Ambitious", "Creative", "Introverted",
    "Social", "Spontaneous", "Thoughtful", "Chill", "Competitive",
)  # fmt: skip
RHYTHM_OPTIONS: Final = (
    "Café & conversations", "Library regular", "Sports & fitness", "Clubs & events",
    "Labs & late nights", "Music & creative stuff", "Hostel chill", "Always exploring",
)  # fmt: skip
HANGOUT_OPTIONS: Final = (
    "Coffee & conversation", "Campus walk", "Canteen date", "Study together", "Watch a movie",
    "Try something new", "Campus event", "Food hunt", "Sports / game", "Sunset & talk",
)  # fmt: skip

PROGRAM_OPTIONS: Final = (
    "Mathematics & Computing", "Computer Science", "Electronics", "Electrical", "Mechanical",
    "Civil", "Other",
)  # fmt: skip
YEAR_OPTIONS: Final = ("1st year", "2nd year", "3rd year", "4th year", "Postgraduate")
CAMPUS_LOCATION_OPTIONS: Final = ("Hostel", "PG nearby", "Day scholar", "Off-campus flat")

INTENT_IDS: Final = (
    "something_real", "slow_burn", "talking_stage", "friends_first", "study_buddy_maybe_more",
    "casual_dating", "open_to_seeing_where_it_goes", "just_exploring",
)  # fmt: skip
# How each intent reads (the app's INTENT_COPY labels), for Guess Me's options.
INTENT_LABELS: Final[dict[str, str]] = {
    "something_real": "Something real",
    "slow_burn": "Slow burn",
    "talking_stage": "Talking stage",
    "friends_first": "Friends first",
    "study_buddy_maybe_more": "Study buddy → maybe more",
    "casual_dating": "Casual dating",
    "open_to_seeing_where_it_goes": "Open to seeing where it goes",
    "just_exploring": "Just exploring",
}
RED_FLAG_IDS: Final = (
    "doesnt_respect_boundaries", "hot_and_cold", "never_takes_accountability",
    "one_sided_effort", "too_controlling", "puts_others_down", "flaky",
    "constant_negativity", "small_lies", "rushes_everything",
)  # fmt: skip

PROMPT_SET_1: Final = (
    "My ideal Sunday is…",
    "The fastest way to win me over is…",
    "One thing I'll never say no to…",
    "You should message me if…",
    "A random fact about me…",
)
PROMPT_SET_2: Final = (
    "I'm surprisingly good at…",
    "I'll always make time for…",
    "The best recommendation I've received…",
    "My most harmless obsession is…",
    "One thing I could talk about for hours…",
)
PROMPT_BANK: Final = PROMPT_SET_1 + PROMPT_SET_2

# Selections: options, and how many a finished profile has.
SELECTIONS: Final[dict[SelectionCategory, tuple[tuple[str, ...], int, int]]] = {
    SelectionCategory.INTEREST: (INTEREST_OPTIONS, 3, 8),
    SelectionCategory.VIBE: (VIBE_OPTIONS, 1, 3),
    SelectionCategory.RHYTHM: (RHYTHM_OPTIONS, 1, 3),
    SelectionCategory.HANGOUT: (HANGOUT_OPTIONS, 1, 2),
}


class Limits:
    """Lengths in characters (``LIMITS`` in the app) and counts."""

    NAME_MIN, NAME_MAX = 2, 40
    SELF_DESCRIPTION_MIN, SELF_DESCRIPTION_MAX = 2, 40
    CUSTOM_OPTION = 30
    CUSTOM_INTENT = 100
    CUSTOM_RED_FLAG = 100
    CUSTOM_PROMPT = 70
    PROMPT_ANSWER_MIN, PROMPT_ANSWER_MAX = 3, 160
    PROMPTS_MAX = 3  # onboarding asks for two; Edit profile allows a third
    BIO_MIN, BIO_MAX = 8, 180
    CITY_MIN, CITY_MAX = 2, 40
    RED_FLAGS_MIN, RED_FLAGS_MAX = 1, 5
    USERNAME_MIN, USERNAME_MAX = 3, 20
    MIN_AGE, MAX_AGE = 18, 100
    SEMESTERS = 10


RESERVED_USERNAMES: Final = frozenset(
    {
        "admin", "administrator", "campuscrush", "crush", "help", "moderator", "official",
        "root", "support", "team", "me", "settings", "system", "api",
    }
)  # fmt: skip
