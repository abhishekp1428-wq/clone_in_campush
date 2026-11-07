"""Profile DTOs, one per audience.

* ``OwnProfileResponse``: the signed-in student's profile, including their
  birth date. Never another student's.
* ``PublicProfileResponse``: what other students may see. No birth date (age
  only), no email, no identity, and **never red flags**.
* ``PrivatePreferencesResponse``: red flags, only for their owner.

There is deliberately no shared base class between them: a field added to one
can't leak into another.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import Identity
from app.modules.colleges.schemas import CollegeSummary
from app.modules.media.schemas import PhotoOut

IntentValue = Literal[
    "something_real",
    "slow_burn",
    "talking_stage",
    "friends_first",
    "study_buddy_maybe_more",
    "casual_dating",
    "open_to_seeing_where_it_goes",
    "just_exploring",
    "custom",
]


class PromptIn(ApiModel):
    question: str = Field(max_length=200)
    answer: str = Field(max_length=400)


class PromptOut(ApiModel):
    question: str
    answer: str
    is_custom: bool


_List = list[str]


class ProfileAnswers(ApiModel):
    """Everything onboarding asks, except photos (uploaded and ordered through
    /v1/profile/me/photos; completion needs at least two) and the college (the
    verified membership, never an answer)."""

    name: str = Field(max_length=200)
    username: str = Field(max_length=40)
    birth_date: date
    identity: Identity
    self_description: str = Field(default="", max_length=200)
    program: str = Field(max_length=200)
    year: str = Field(max_length=200)
    semester: str = Field(max_length=40)
    graduation_year: str = Field(max_length=8)
    city: str = Field(max_length=200)
    campus_location: str = Field(default="", max_length=200)
    intention: IntentValue
    custom_intention: str = Field(default="", max_length=400)
    interests: _List = Field(max_length=20)
    vibes: _List = Field(max_length=20)
    campus_rhythm: _List = Field(max_length=20)
    first_hangout: _List = Field(max_length=20)
    red_flags: _List = Field(max_length=20)
    custom_red_flag: str = Field(default="", max_length=400)
    prompts: list[PromptIn] = Field(max_length=5)
    bio: str = Field(max_length=600)


class ProfileEdit(ApiModel):
    """Edit profile: any subset of the public answers, plus the version read."""

    version: int
    name: str | None = Field(default=None, max_length=200)
    username: str | None = Field(default=None, max_length=40)
    program: str | None = Field(default=None, max_length=200)
    year: str | None = Field(default=None, max_length=200)
    semester: str | None = Field(default=None, max_length=40)
    graduation_year: str | None = Field(default=None, max_length=8)
    city: str | None = Field(default=None, max_length=200)
    campus_location: str | None = Field(default=None, max_length=200)
    intention: IntentValue | None = None
    custom_intention: str | None = Field(default=None, max_length=400)
    interests: _List | None = Field(default=None, max_length=20)
    vibes: _List | None = Field(default=None, max_length=20)
    campus_rhythm: _List | None = Field(default=None, max_length=20)
    first_hangout: _List | None = Field(default=None, max_length=20)
    prompts: list[PromptIn] | None = Field(default=None, max_length=5)
    bio: str | None = Field(default=None, max_length=600)


class OwnProfileResponse(ApiModel):
    username: str
    name: str
    birth_date: date
    age: int
    identity: Identity
    self_description: str
    college: CollegeSummary
    program: str
    year: str
    semester: str
    graduation_year: str
    city: str
    campus_location: str
    intention: IntentValue
    custom_intention: str
    interests: _List
    vibes: _List
    campus_rhythm: _List
    first_hangout: _List
    prompts: list[PromptOut]
    bio: str
    # Processed photos in order; the first is the main photo.
    photos: list[PhotoOut]
    completeness: int
    onboarding_completed_at: datetime
    version: int


class PublicProfileResponse(ApiModel):
    # Opaque and stable (not the account id, which would reveal when they joined).
    # Discover, passes, likes, blocks and reports refer to people by it.
    # Branch and year are deliberately absent: on one campus they narrow someone
    # down to a handful of people, and anything sent here is readable in the browser.
    id: uuid.UUID
    username: str
    name: str
    age: int
    college: CollegeSummary
    city: str
    campus_location: str
    intention: IntentValue
    custom_intention: str
    interests: _List
    vibes: _List
    campus_rhythm: _List
    first_hangout: _List
    prompts: list[PromptOut]
    bio: str
    photos: list[PhotoOut]
    # College email and live check both passed.
    verified: bool


class PrivatePreferencesResponse(ApiModel):
    red_flags: _List
    custom_red_flag: str


class PrivatePreferencesUpdate(ApiModel):
    red_flags: _List = Field(max_length=20)
    custom_red_flag: str = Field(default="", max_length=400)


class DraftPrompt(ApiModel):
    q: str = Field(default="", max_length=200)
    a: str = Field(default="", max_length=400)


class DraftAnswers(ApiModel):
    """The app's in-progress answers, as typed (lenient: partial and unchecked,
    only bounded in size). Stored encrypted; checked for real at completion."""

    name: str = Field(default="", max_length=200)
    username: str = Field(default="", max_length=40)
    dob_day: str = Field(default="", max_length=2)
    dob_month: str = Field(default="", max_length=2)
    dob_year: str = Field(default="", max_length=4)
    gender: str = Field(default="", max_length=20)
    self_description: str = Field(default="", max_length=200)
    program: str = Field(default="", max_length=200)
    year: str = Field(default="", max_length=200)
    semester: str = Field(default="", max_length=40)
    graduation_year: str = Field(default="", max_length=8)
    city: str = Field(default="", max_length=200)
    campus_location: str = Field(default="", max_length=200)
    intention: str = Field(default="", max_length=40)
    custom_intention: str = Field(default="", max_length=400)
    interests: _List = Field(default_factory=list, max_length=20)
    vibes: _List = Field(default_factory=list, max_length=20)
    campus_rhythm: _List = Field(default_factory=list, max_length=20)
    red_flags: _List = Field(default_factory=list, max_length=20)
    custom_red_flag: str = Field(default="", max_length=400)
    first_hangout: _List = Field(default_factory=list, max_length=20)
    prompt1: DraftPrompt = Field(default_factory=DraftPrompt)
    prompt2: DraftPrompt = Field(default_factory=DraftPrompt)
    bio: str = Field(default="", max_length=600)


class OnboardingState(ApiModel):
    """Where the student is in onboarding (the server keeps it)."""

    phase: Literal["intro", "question"]
    step_index: int = Field(ge=0, le=15)
    data: DraftAnswers


class OnboardingStateResponse(OnboardingState):
    completed: bool
    updated_at: datetime | None


class UsernameCheckRequest(ApiModel):
    usernames: list[str] = Field(min_length=1, max_length=10)


class UsernameCheckResponse(ApiModel):
    available: list[str]
