"""Building the profile responses (shared by the profiles and discovery routers).

One builder per DTO; see ``schemas.py`` for what each audience may see.
"""

from __future__ import annotations

from app.db.enums import SelectionCategory
from app.db.models import College
from app.modules.colleges.schemas import CollegeSummary
from app.modules.media.schemas import PhotoOut
from app.modules.profiles.schemas import (
    IntentValue,
    OwnProfileResponse,
    PromptOut,
    PublicProfileResponse,
)
from app.modules.profiles.service import ProfileBundle, profile_not_found


def _intent(bundle: ProfileBundle) -> tuple[IntentValue, str]:
    profile = bundle.profile
    if profile.intent_id:
        intent: IntentValue = profile.intent_id  # type: ignore[assignment]  # stored from INTENT_IDS
        return intent, ""
    return "custom", profile.intent_custom or ""


def _prompts(bundle: ProfileBundle) -> list[PromptOut]:
    return [
        PromptOut(question=p.question, answer=p.answer, is_custom=p.is_custom)
        for p in bundle.prompts
    ]


def own_response(
    bundle: ProfileBundle, college: College, photos: list[PhotoOut]
) -> OwnProfileResponse:
    profile = bundle.profile
    intention, custom = _intent(bundle)
    if profile.onboarding_completed_at is None:  # load_bundle only returns finished profiles
        raise profile_not_found()
    return OwnProfileResponse(
        username=profile.username,
        name=profile.name,
        birth_date=profile.birth_date,
        age=bundle.age,
        identity=profile.identity,
        self_description=profile.identity_custom or "",
        college=CollegeSummary.of(college),
        program=profile.program,
        year=profile.year,
        semester=profile.semester,
        graduation_year=profile.graduation_year,
        city=profile.city,
        campus_location=profile.campus_location or "",
        intention=intention,
        custom_intention=custom,
        interests=bundle.values(SelectionCategory.INTEREST),
        vibes=bundle.values(SelectionCategory.VIBE),
        campus_rhythm=bundle.values(SelectionCategory.RHYTHM),
        first_hangout=bundle.values(SelectionCategory.HANGOUT),
        prompts=_prompts(bundle),
        bio=profile.bio,
        photos=photos,
        completeness=profile.completeness,
        onboarding_completed_at=profile.onboarding_completed_at,
        version=profile.version,
    )


def public_response(
    bundle: ProfileBundle, college: College, verified: bool, photos: list[PhotoOut]
) -> PublicProfileResponse:
    profile = bundle.profile
    intention, custom = _intent(bundle)
    return PublicProfileResponse(
        id=profile.public_id,
        username=profile.username,
        name=profile.name,
        age=bundle.age,
        college=CollegeSummary.of(college),
        program=profile.program,
        year=profile.year,
        city=profile.city,
        campus_location=profile.campus_location or "",
        intention=intention,
        custom_intention=custom,
        interests=bundle.values(SelectionCategory.INTEREST),
        vibes=bundle.values(SelectionCategory.VIBE),
        campus_rhythm=bundle.values(SelectionCategory.RHYTHM),
        first_hangout=bundle.values(SelectionCategory.HANGOUT),
        prompts=_prompts(bundle),
        bio=profile.bio,
        photos=photos,
        verified=verified,
    )
