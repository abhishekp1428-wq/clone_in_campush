"""/v1/auth: sign in with an emailed code or Google, restore, log out."""

from __future__ import annotations

import math
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, not_found, service_unavailable
from app.core.logging import get_logger
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.models import College, Profile, User
from app.infra.outbox import emit
from app.modules.auth.deps import IpHashDep, OptionalUserDep, RateLimiterDep
from app.modules.auth.google import GoogleTokenVerifier, sign_in_with_google
from app.modules.auth.otp import IssuedChallenge, OtpService
from app.modules.auth.schemas import (
    AuthResult,
    ChallengeResponse,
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
        code_supplied=issued.challenge.reviewer_access_id is not None,
    )


async def _end_previous_session(db: AsyncSession, request: Request, settings: Settings) -> None:
    """Signing in on a browser that already holds a session ends that session.

    The new cookie overwrites the old one, but the old row stayed live until it
    expired, so anyone holding a copy of the old cookie kept that account.
    Committed with the new session.
    """
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        return
    revoked = await revoke_session(db, token)
    if revoked is not None:
        emit(
            db,
            SESSION_REVOKED,
            {"sessionId": str(revoked.session_id), "userId": str(revoked.user_id)},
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
        id_verified=user.id_verified_at is not None,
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
    await _end_previous_session(db, request, settings)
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
    await _end_previous_session(db, request, settings)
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
    # This answer decides which screen the app opens on, so it reports the
    # student's real college and verification state. Standing in a fabricated
    # "Campus Crush University" with `humanVerified: true` sent a half-set-up
    # account straight past the verification and onboarding guards, which then
    # refused every call the screens behind them made.
    row = await db.get(User, user.id)
    if row is None:
        return SessionResponse(authenticated=False)
    membership = await membership_of(db, row.id)
    return SessionResponse(
        authenticated=True,
        user=await _session_user(db, row, membership[1] if membership else None),
    )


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
        except (SQLAlchemyError, OSError) as exc:
            # Clearing the cookie anyway would look like a sign-out while the
            # session stayed valid for anyone holding a copy of it. Say so, and
            # let the app try again.
            log.warning("session_revocation_failed", error_type=type(exc).__name__)
            raise service_unavailable(
                "sign_out_failed", "Couldn't sign you out just now. Try again."
            ) from exc
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response, settings)
    return response
