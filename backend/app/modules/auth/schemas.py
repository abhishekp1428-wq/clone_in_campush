"""Auth request/response models."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import Field

from app.core.schemas import ApiModel
from app.modules.colleges.schemas import CollegeSummary


class StartEmailRequest(ApiModel):
    # Validated and normalised by the service (so the error code is stable).
    email: str = Field(min_length=3, max_length=320)


class ChallengeResponse(ApiModel):
    challenge_id: uuid.UUID
    email: str
    expires_at: datetime
    resend_available_at: datetime
    # The same two moments relative to the response, so clients don't depend on
    # the device clock being right.
    expires_in_seconds: int
    resend_after_seconds: int
    # True only for a provisioned reviewer account (auth.reviewer), whose code
    # is handed over rather than emailed. The screen otherwise tells them to
    # check an inbox that will never receive anything, which is how a payment
    # gateway's reviewer concludes the app is broken. It says nothing secret:
    # only that no email was sent to an address the caller already typed.
    code_supplied: bool = False


class ResendRequest(ApiModel):
    challenge_id: uuid.UUID


class VerifyEmailRequest(ApiModel):
    challenge_id: uuid.UUID
    code: str = Field(pattern=r"^\d{6}$")
    # Optional, offered on the join screen for a student whose college hasn't
    # given them an address yet, so someone can reach them about their ID check.
    # Kept only on a brand-new account, never a way to sign in. E.164-ish:
    # an optional +, then 7 to 15 digits.
    phone: str | None = Field(default=None, pattern=r"^\+?\d{7,15}$")


class GoogleSignInRequest(ApiModel):
    # The ID token (JWT) returned by Google Identity Services.
    credential: str = Field(min_length=20, max_length=4096)


class SessionUser(ApiModel):
    id: uuid.UUID
    email: str
    created_at: datetime
    # The college their email (or Google account) proved; null only for
    # accounts from before college verification existed.
    college: CollegeSummary | None
    # Passed the liveness check (Phase 6). Separate from college verification.
    human_verified: bool
    # Finished onboarding (Phase 7): the app fetches the profile only then.
    profile_complete: bool


class AuthResult(ApiModel):
    user: SessionUser
    is_new_user: bool


class SessionResponse(ApiModel):
    authenticated: bool
    user: SessionUser | None = None
