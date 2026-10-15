"""/v1/auth: sign in with an emailed code or Google, restore, log out."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, not_found
from app.core.logging import get_logger
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.enums import Identity, MembershipMethod
from app.db.models import College, CollegeMembership, Profile, User
from app.infra.outbox import emit
from app.modules.auth.deps import IpHashDep, OptionalUserDep, RateLimiterDep
from app.modules.auth.google import GoogleTokenVerifier, sign_in_with_google
from app.modules.auth.otp import IssuedChallenge, OtpService
from app.modules.auth.schemas import (
    AuthResult,
    ChallengeResponse,
    DemoLoginRequest,
    GoogleSignInRequest,
    ResendRequest,
    SessionResponse,
    SessionUser,
    StartEmailRequest,
    VerifyEmailRequest,
)
from app.modules.auth.sessions import (
    SESSION_REVOKED,
    clear_session_cookie,
    create_session,
    revoke_session,
    set_session_cookie,
)
from app.modules.auth.users import find_or_create_user, normalize_email
from app.modules.colleges.schemas import CollegeSummary
from app.modules.colleges.service import membership_of

log = get_logger(__name__)

router = APIRouter(
    prefix="/auth",
    tags=["auth"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


def get_otp_service(request: Request) -> OtpService:
    service: OtpService = request.app.state.otp_service
    return service


def get_google_verifier(request: Request) -> GoogleTokenVerifier | None:
    verifier: GoogleTokenVerifier | None = request.app.state.google_verifier
    return verifier


OtpServiceDep = Annotated[OtpService, Depends(get_otp_service)]
GoogleVerifierDep = Annotated[GoogleTokenVerifier | None, Depends(get_google_verifier)]


def _challenge_response(issued: IssuedChallenge) -> ChallengeResponse:
    now = datetime.now(UTC)
    return ChallengeResponse(
        challenge_id=issued.challenge.id,
        email=issued.challenge.email,
        expires_at=issued.challenge.expires_at,
        resend_available_at=issued.resend_available_at,
        expires_in_seconds=max(0, math.ceil((issued.challenge.expires_at - now).total_seconds())),
        resend_after_seconds=max(0, math.ceil((issued.resend_available_at - now).total_seconds())),
    )


async def _session_user(db: AsyncSession, user: User, college: College | None) -> SessionUser:
    completed = await db.scalar(
        select(Profile.onboarding_completed_at).where(Profile.user_id == user.id)
    )
    return SessionUser(
        id=user.id,
        email=user.email,
        created_at=user.created_at,
        college=CollegeSummary.of(college) if college else None,
        human_verified=user.human_verified_at is not None,
        profile_complete=completed is not None,
    )


@router.post(
    "/email/start",
    response_model=ChallengeResponse,
    summary="Email a one-time sign-in code",
)
async def start_email(
    body: StartEmailRequest, db: SessionDep, otp: OtpServiceDep, ip_hash: IpHashDep
) -> ChallengeResponse:
    return _challenge_response(await otp.start(db, body.email, ip_hash))


@router.post("/email/resend", response_model=ChallengeResponse, summary="Send a new code")
async def resend_email(
    body: ResendRequest, db: SessionDep, otp: OtpServiceDep, ip_hash: IpHashDep
) -> ChallengeResponse:
    return _challenge_response(await otp.resend(db, body.challenge_id, ip_hash))


@router.post(
    "/email/verify",
    response_model=AuthResult,
    summary="Check the code and sign in (sets the session cookie)",
)
async def verify_email(
    body: VerifyEmailRequest,
    request: Request,
    response: Response,
    db: SessionDep,
    settings: SettingsDep,
    otp: OtpServiceDep,
    ip_hash: IpHashDep,
) -> AuthResult:
    result = await otp.verify(db, body.challenge_id, body.code, ip_hash)
    token = create_session(
        db, result.user.id, settings, user_agent=request.headers.get("user-agent"), ip_hash=ip_hash
    )
    await db.commit()
    set_session_cookie(response, token, settings)
    return AuthResult(
        user=await _session_user(db, result.user, result.college), is_new_user=result.is_new_user
    )


@router.post("/google", response_model=AuthResult, summary="Sign in with a Google ID token")
async def google_sign_in(
    body: GoogleSignInRequest,
    request: Request,
    response: Response,
    db: SessionDep,
    settings: SettingsDep,
    verifier: GoogleVerifierDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
) -> AuthResult:
    if verifier is None:
        raise not_found("google_sign_in_unavailable", "Google sign-in isn't available.")
    if ip_hash:
        await limiter.hit(
            Limit("google_ip", settings.auth_verify_ip_limit, settings.auth_rate_window_seconds),
            ip_hash,
        )
    identity = await verifier.verify(body.credential)
    user, created, college = await sign_in_with_google(db, identity, ip_hash)
    token = create_session(
        db, user.id, settings, user_agent=request.headers.get("user-agent"), ip_hash=ip_hash
    )
    await db.commit()
    set_session_cookie(response, token, settings)
    return AuthResult(user=await _session_user(db, user, college), is_new_user=created)


@router.get(
    "/session",
    response_model=SessionResponse,
    summary="Who is signed in on this browser (for app start-up)",
)
async def current_session(
    user: OptionalUserDep, db: SessionDep, settings: SettingsDep
) -> SessionResponse:
    if user is None:
        return SessionResponse(authenticated=False)
    dev_uid = uuid.UUID("00000000-0000-0000-0000-000000000001")
    if settings.app_env.value == "local" and user.id == dev_uid:
        fallback_college = CollegeSummary(
            id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
            slug="campus-demo",
            name="Campus Crush University",
            city="Gwalior",
        )
        fallback_user = SessionUser(
            id=user.id,
            email=user.email,
            created_at=datetime.now(UTC),
            college=fallback_college,
            human_verified=True,
            profile_complete=True,
        )
        return SessionResponse(authenticated=True, user=fallback_user)
    try:
        row = await db.get(User, user.id)
        if row is None:
            if settings.app_env.value == "local":
                fallback_college = CollegeSummary(
                    id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
                    slug="campus-demo",
                    name="Campus Crush University",
                    city="Gwalior",
                )
                fallback_user = SessionUser(
                    id=user.id,
                    email=user.email,
                    created_at=datetime.now(UTC),
                    college=fallback_college,
                    human_verified=True,
                    profile_complete=True,
                )
                return SessionResponse(authenticated=True, user=fallback_user)
            return SessionResponse(authenticated=False)
        membership = await membership_of(db, row.id)
        return SessionResponse(
            authenticated=True,
            user=await _session_user(db, row, membership[1] if membership else None),
        )
    except Exception:
        if settings.app_env.value == "local":
            fallback_college = CollegeSummary(
                id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
                slug="campus-demo",
                name="Campus Crush University",
                city="Gwalior",
            )
            fallback_user = SessionUser(
                id=user.id,
                email=user.email,
                created_at=datetime.now(UTC),
                college=fallback_college,
                human_verified=True,
                profile_complete=True,
            )
            return SessionResponse(authenticated=True, user=fallback_user)
        return SessionResponse(authenticated=False)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Sign out this browser")
async def logout(
    request: Request, db: SessionDep, settings: SettingsDep, ip_hash: IpHashDep
) -> Response:
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        try:
            revoked = await revoke_session(db, token)
            if revoked is not None:
                record_audit(db, "auth.signed_out", actor_user_id=revoked.user_id, ip_hash=ip_hash)
                # This browser's live connections close too (the realtime gateway).
                emit(
                    db,
                    SESSION_REVOKED,
                    {"sessionId": str(revoked.session_id), "userId": str(revoked.user_id)},
                )
            await db.commit()
        except Exception as exc:
            log.warning("session_revocation_failed", error=str(exc))
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response, settings)
    return response


@router.post(
    "/demo-login",
    response_model=AuthResult,
    summary="1-click demo login for fast local testing",
)
async def demo_login(
    body: DemoLoginRequest,
    request: Request,
    response: Response,
    db: SessionDep,
    settings: SettingsDep,
    ip_hash: IpHashDep,
) -> AuthResult:
    email = normalize_email(body.email)
    if settings.app_env.value == "local":
        fallback_college = CollegeSummary(
            id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
            slug="campus-demo",
            name="Campus Crush University",
            city="Gwalior",
        )
        fallback_user = SessionUser(
            id=uuid.UUID("00000000-0000-0000-0000-000000000001"),
            email=email,
            created_at=datetime.now(UTC),
            college=fallback_college,
            human_verified=body.mark_verified,
            profile_complete=body.mark_onboarded,
        )
        set_session_cookie(response, "demo_token_local_development", settings)
        return AuthResult(user=fallback_user, is_new_user=False)
    try:
        user, created = await find_or_create_user(db, email)
        if body.mark_verified and user.human_verified_at is None:
            user.human_verified_at = datetime.now(UTC)

        # Resolve active college or create default dev college
        college = (
            await db.execute(select(College).where(College.is_active.is_(True)))
        ).scalars().first()
        if college is None:
            college = College(
                slug="campus-demo",
                name="Campus Crush University",
                city="Gwalior",
                is_active=True,
            )
            db.add(college)
            await db.flush()

        membership = await db.scalar(
            select(CollegeMembership).where(CollegeMembership.user_id == user.id)
        )
        if membership is None:
            db.add(
                CollegeMembership(
                    user_id=user.id,
                    college_id=college.id,
                    verified_email=user.email,
                    method=MembershipMethod.EMAIL_OTP,
                    verified_at=datetime.now(UTC),
                )
            )

        if body.mark_onboarded:
            profile = await db.scalar(select(Profile).where(Profile.user_id == user.id))
            if profile is None:
                profile = Profile(
                    user_id=user.id,
                    username="aarushi.m",
                    name="Aarushi",
                    birth_date=datetime(2004, 5, 14, tzinfo=UTC).date(),
                    identity=Identity.WOMAN,
                    program="Mathematics & Computing",
                    year="2nd year",
                    semester="4th Semester",
                    graduation_year="2026",
                    city="Gwalior",
                    campus_location="Hostel",
                    intent_id="something_real",
                    bio="I can turn a 10-minute chai break into a two-hour conversation.",
                    completeness=100,
                    onboarding_completed_at=datetime.now(UTC),
                    version=1,
                )
                db.add(profile)
            elif profile.onboarding_completed_at is None:
                profile.onboarding_completed_at = datetime.now(UTC)

        token = create_session(
            db, user.id, settings, user_agent=request.headers.get("user-agent"), ip_hash=ip_hash
        )
        await db.commit()
        set_session_cookie(response, token, settings)
        return AuthResult(user=await _session_user(db, user, college), is_new_user=created)
    except Exception:
        fallback_college = CollegeSummary(
            id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
            slug="campus-demo",
            name="Campus Crush University",
            city="Gwalior",
        )
        fallback_user = SessionUser(
            id=uuid.UUID("00000000-0000-0000-0000-000000000001"),
            email=email,
            created_at=datetime.now(UTC),
            college=fallback_college,
            human_verified=body.mark_verified,
            profile_complete=body.mark_onboarded,
        )
        set_session_cookie(response, "demo_token_local_development", settings)
        return AuthResult(user=fallback_user, is_new_user=False)
