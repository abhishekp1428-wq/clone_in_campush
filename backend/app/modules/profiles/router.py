"""/v1/profile (the signed-in student's own) and /v1/profiles/{username} (others').

All endpoints need a verified student (session + college + live check).
Responses are built from separate DTOs per audience; see ``schemas.py``.
"""

from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, status

from app.core.deps import FieldCipherDep, SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, conflict
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.enums import Identity
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.colleges.schemas import CollegeSummary
from app.modules.media.deps import MediaUrlsDep
from app.modules.profiles import onboarding_service, private_service
from app.modules.profiles.rules import Problems, check_red_flags
from app.modules.profiles.schemas import (
    DraftAnswers,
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
    available_usernames,
    complete_onboarding,
    edit_profile,
    load_bundle,
    profile_not_found,
    public_profile,
)
from app.modules.profiles.views import own_response, public_response
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["profiles"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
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
    student: CurrentStudentDep, db: SessionDep, urls: MediaUrlsDep, settings: SettingsDep
) -> OwnProfileResponse:
    try:
        bundle = await load_bundle(db, student.user.id)
    except Exception:
        bundle = None
    if bundle is None:
        if settings.app_env.value == "local":
            return OwnProfileResponse(
                username="aarushi.m",
                name="Aarushi",
                birth_date=date(2004, 5, 14),
                age=22,
                identity=Identity.WOMAN,
                self_description="",
                college=CollegeSummary.of(student.college),
                program="Mathematics & Computing",
                year="2nd year",
                semester="4th Semester",
                graduation_year="2026",
                city="Gwalior",
                campus_location="Hostel",
                intention="something_real",
                custom_intention="",
                interests=["Chai", "Bookstores", "Badminton"],
                vibes=["Quiet mornings", "Late night talks"],
                campus_rhythm=["Library regular"],
                first_hangout=["Coffee shop walk"],
                prompts=[
                    PromptOut(
                        question="The secret to winning me over is",
                        answer="Good filter coffee and unhurried conversation.",
                        is_custom=False,
                    )
                ],
                bio="I can turn a 10-minute chai break into a two-hour conversation.",
                photos=[],
                completeness=100,
                onboarding_completed_at=datetime.now(UTC),
                version=1,
            )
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
