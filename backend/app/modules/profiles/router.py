"""/v1/profile (the signed-in student's own) and /v1/profiles/{username} (others').

All endpoints need a verified student (session + college + live check).
Responses are built from separate DTOs per audience; see ``schemas.py``.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.core.crypto import FieldCipher
from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, conflict
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.enums import SelectionCategory
from app.db.models import College
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.colleges.schemas import CollegeSummary
from app.modules.media.deps import MediaUrlsDep
from app.modules.media.schemas import PhotoOut
from app.modules.profiles import onboarding_service, private_service
from app.modules.profiles.rules import Problems, check_red_flags
from app.modules.profiles.schemas import (
    DraftAnswers,
    IntentValue,
    OnboardingState,
    OnboardingStateResponse,
    OwnProfileResponse,
    PrivatePreferencesResponse,
    PrivatePreferencesUpdate,
    ProfileAnswers,
    ProfileEdit,
    PromptOut,
    PublicProfileResponse,
    UsernameCheckRequest,
    UsernameCheckResponse,
)
from app.modules.profiles.service import (
    ProfileBundle,
    available_usernames,
    complete_onboarding,
    edit_profile,
    load_bundle,
    profile_not_found,
    public_profile,
)
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["profiles"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


def get_field_cipher(request: Request) -> FieldCipher:
    cipher: FieldCipher = request.app.state.field_cipher
    return cipher


FieldCipherDep = Annotated[FieldCipher, Depends(get_field_cipher)]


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


# --- onboarding --------------------------------------------------------------------------------


@router.get(
    "/profile/onboarding",
    response_model=OnboardingStateResponse,
    summary="Where the student is in onboarding (resume after any restart)",
)
async def get_onboarding(
    student: CurrentStudentDep, db: SessionDep, cipher: FieldCipherDep
) -> OnboardingStateResponse:
    if await load_bundle(db, student.user.id) is not None:
        return OnboardingStateResponse(
            phase="question", step_index=15, data=DraftAnswers(), completed=True, updated_at=None
        )
    stored = await onboarding_service.load_draft(db, cipher, student.user.id)
    if stored is None:
        return OnboardingStateResponse(
            phase="intro", step_index=0, data=DraftAnswers(), completed=False, updated_at=None
        )
    return OnboardingStateResponse(
        **stored.state.model_dump(), completed=False, updated_at=stored.updated_at
    )


@router.put(
    "/profile/onboarding",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Save onboarding progress (autosaved by the app)",
)
async def save_onboarding(
    body: OnboardingState, student: CurrentStudentDep, db: SessionDep, cipher: FieldCipherDep
) -> None:
    if await load_bundle(db, student.user.id) is not None:
        raise conflict("onboarding_already_completed", "Your profile is already set up.")
    await onboarding_service.save_draft(db, cipher, student.user.id, body)
    await db.commit()


@router.post(
    "/profile/onboarding/complete",
    status_code=status.HTTP_201_CREATED,
    response_model=OwnProfileResponse,
    summary="Finish onboarding: every answer is checked, then the profile is created",
)
async def finish_onboarding(
    body: ProfileAnswers,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    ip_hash: IpHashDep,
    urls: MediaUrlsDep,
) -> OwnProfileResponse:
    bundle = await complete_onboarding(db, cipher, student.user.id, body, ip_hash)
    return own_response(bundle, student.college, await urls.photos(bundle.photos))


# --- own profile ---------------------------------------------------------------------------------


@router.get("/profile/me", response_model=OwnProfileResponse, summary="The student's own profile")
async def get_own_profile(
    student: CurrentStudentDep, db: SessionDep, urls: MediaUrlsDep
) -> OwnProfileResponse:
    bundle = await load_bundle(db, student.user.id)
    if bundle is None:
        raise profile_not_found()
    return own_response(bundle, student.college, await urls.photos(bundle.photos))


@router.patch(
    "/profile/me",
    response_model=OwnProfileResponse,
    summary="Edit profile (send the version you read; 409 if it changed meanwhile)",
)
async def update_own_profile(
    body: ProfileEdit,
    student: CurrentStudentDep,
    db: SessionDep,
    ip_hash: IpHashDep,
    urls: MediaUrlsDep,
) -> OwnProfileResponse:
    bundle = await edit_profile(db, student.user.id, body, ip_hash)
    return own_response(bundle, student.college, await urls.photos(bundle.photos))


@router.get(
    "/profile/me/private-preferences",
    response_model=PrivatePreferencesResponse,
    summary="The student's red flags (only ever returned to them)",
)
async def get_private_preferences(
    student: CurrentStudentDep, db: SessionDep, cipher: FieldCipherDep
) -> PrivatePreferencesResponse:
    if await load_bundle(db, student.user.id) is None:
        raise profile_not_found()
    stored = await private_service.read_red_flags(db, cipher, student.user.id)
    return PrivatePreferencesResponse(red_flags=stored.ids, custom_red_flag=stored.custom)


@router.put(
    "/profile/me/private-preferences",
    response_model=PrivatePreferencesResponse,
    summary="Replace the student's red flags",
)
async def put_private_preferences(
    body: PrivatePreferencesUpdate,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
) -> PrivatePreferencesResponse:
    if await load_bundle(db, student.user.id) is None:
        raise profile_not_found()
    problems = Problems()
    red_flags = check_red_flags(body.red_flags, body.custom_red_flag, problems)
    problems.raise_if_any()
    await private_service.replace_red_flags(db, cipher, student.user.id, red_flags)
    await db.commit()
    return PrivatePreferencesResponse(
        red_flags=red_flags.ids, custom_red_flag=red_flags.custom or ""
    )


@router.post(
    "/profile/usernames/availability",
    response_model=UsernameCheckResponse,
    summary="Which of these usernames the student could take",
)
async def usernames_availability(
    body: UsernameCheckRequest,
    student: CurrentStudentDep,
    db: SessionDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> UsernameCheckResponse:
    await limiter.hit(Limit("username_check", 120, 60), str(student.user.id))
    return UsernameCheckResponse(
        available=await available_usernames(db, body.usernames, student.user.id)
    )


# --- other students ------------------------------------------------------------------------------


@router.get(
    "/profiles/{username}",
    response_model=PublicProfileResponse,
    summary="Another student's public profile (never private preferences)",
)
async def get_public_profile(
    username: str, student: CurrentStudentDep, db: SessionDep, urls: MediaUrlsDep
) -> PublicProfileResponse:
    view = await public_profile(db, student.user.id, username)
    photos = await urls.photos(view.bundle.photos)
    return public_response(view.bundle, view.college, view.verified, photos)
