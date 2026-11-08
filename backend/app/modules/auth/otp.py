"""Passwordless sign-in with a one-time code sent to the student's email.

Security properties (see docs/production/phase-04/SECURITY.md):
* 6-digit codes from a CSPRNG, stored only as HMAC-SHA256(AUTH_SECRET, id, code).
* Single use; expire after ``AUTH_OTP_TTL_SECONDS``; a newer request invalidates
  older codes for the same address.
* At most ``AUTH_OTP_MAX_ATTEMPTS`` wrong guesses per challenge (cumulative
  across resends; a locked challenge can't be resent, only started over, which
  the per-email rate limit caps); resends have a cooldown and a maximum, and
  replace the code, including an expired one.
* Requests are rate limited per email and per IP (Redis).
* Verification locks the challenge row, so concurrent guesses can't exceed the cap.
* The response to "send a code" is the same whether or not an account exists.
* Codes are only sent to addresses on an active college domain, and a correct
  code records the student's college membership (Phase 5).
* Codes are never logged.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, service_unavailable, too_many_requests, unprocessable
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.core.security import constant_time_equals, keyed_hash, new_otp
from app.db.enums import AuthProvider, MembershipMethod
from app.db.models import College, OtpChallenge, User
from app.infra.email import EmailDeliveryError, EmailSender
from app.modules.auth.emails import sign_in_code_email
from app.modules.auth.users import find_or_create_user, link_identity, normalize_email
from app.modules.colleges.service import record_membership, require_college

log = get_logger(__name__)


def code_expired() -> AppError:
    return AppError(410, "code_expired", "This code has expired. Request a new one.")


def attempts_exhausted(retry_after: int) -> AppError:
    return too_many_requests(
        retry_after, "code_attempts_exhausted", "Too many wrong codes. Request a new one."
    )


@dataclass(frozen=True)
class IssuedChallenge:
    challenge: OtpChallenge
    resend_available_at: datetime


@dataclass(frozen=True)
class VerifiedSignIn:
    user: User
    is_new_user: bool
    challenge: OtpChallenge
    college: College


class OtpService:
    def __init__(self, settings: Settings, limiter: RateLimiter, sender: EmailSender) -> None:
        self.settings = settings
        self.limiter = limiter
        self.sender = sender
        self.secret = settings.auth_secret.get_secret_value()

    # --- helpers -----------------------------------------------------------------
    def _code_hash(self, challenge_id: uuid.UUID, code: str) -> str:
        return keyed_hash(self.secret, "otp", str(challenge_id), code)

    def _limit(self, bucket: str, max_hits: int) -> Limit:
        return Limit(bucket, max_hits, self.settings.auth_rate_window_seconds)

    def _cooldown(self) -> timedelta:
        return timedelta(seconds=self.settings.auth_otp_resend_cooldown_seconds)

    async def _deliver(self, email: str, code: str) -> None:
        minutes = max(1, self.settings.auth_otp_ttl_seconds // 60)
        try:
            await self.sender.send(sign_in_code_email(email, code, minutes))
        except EmailDeliveryError as exc:
            raise service_unavailable(
                "email_unavailable", "We couldn't send the code right now. Try again."
            ) from exc

    # --- public ------------------------------------------------------------------
    async def start(self, db: AsyncSession, raw_email: str, ip_hash: str | None) -> IssuedChallenge:
        email = normalize_email(raw_email)
        await require_college(db, email)
        await self.limiter.hit(
            self._limit("otp_start_email", self.settings.auth_otp_email_limit),
            keyed_hash(self.secret, "email", email),
        )
        if ip_hash:
            await self.limiter.hit(
                self._limit("otp_start_ip", self.settings.auth_otp_ip_limit), ip_hash
            )

        now = datetime.now(UTC)
        await db.execute(
            update(OtpChallenge)
            .where(
                OtpChallenge.email == email,
                OtpChallenge.consumed_at.is_(None),
                OtpChallenge.invalidated_at.is_(None),
            )
            .values(invalidated_at=now)
        )
        code = new_otp()
        challenge_id = uuid7()
        challenge = OtpChallenge(
            id=challenge_id,
            email=email,
            code_hash=self._code_hash(challenge_id, code),
            expires_at=now + timedelta(seconds=self.settings.auth_otp_ttl_seconds),
            attempts=0,
            max_attempts=self.settings.auth_otp_max_attempts,
            sends=1,
            last_sent_at=now,
            ip_hash=ip_hash,
        )
        db.add(challenge)
        await db.flush()
        await self._deliver(email, code)  # on failure the transaction rolls back
        await db.commit()
        log.info("otp_sent", challenge_id=str(challenge_id))
        return IssuedChallenge(challenge, now + self._cooldown())

    async def resend(
        self, db: AsyncSession, challenge_id: uuid.UUID, ip_hash: str | None
    ) -> IssuedChallenge:
        if ip_hash:
            await self.limiter.hit(
                self._limit("otp_start_ip", self.settings.auth_otp_ip_limit), ip_hash
            )
        challenge = await db.get(OtpChallenge, challenge_id, with_for_update=True)
        now = datetime.now(UTC)
        # An expired code can be replaced (that's what "resend" is for); a used,
        # superseded or unknown challenge can't.
        if (
            challenge is None
            or challenge.consumed_at is not None
            or challenge.invalidated_at is not None
        ):
            raise code_expired()
        if challenge.attempts >= challenge.max_attempts:
            # A new code wouldn't help: the attempt cap spans resends. Start over.
            raise attempts_exhausted(self.settings.auth_otp_resend_cooldown_seconds)
        available_at = challenge.last_sent_at + self._cooldown()
        if now < available_at:
            raise too_many_requests(
                int((available_at - now).total_seconds()) + 1,
                "resend_too_soon",
                "Wait a moment before asking for another code.",
            )
        if challenge.sends >= self.settings.auth_otp_max_sends:
            raise too_many_requests(
                self.settings.auth_rate_window_seconds,
                "resend_limit_reached",
                "Too many codes sent. Start again in a while.",
            )
        code = new_otp()
        challenge.code_hash = self._code_hash(challenge.id, code)
        challenge.sends += 1
        challenge.last_sent_at = now
        challenge.expires_at = now + timedelta(seconds=self.settings.auth_otp_ttl_seconds)
        await db.flush()
        await self._deliver(challenge.email, code)
        await db.commit()
        log.info("otp_resent", challenge_id=str(challenge.id))
        return IssuedChallenge(challenge, now + self._cooldown())

    async def verify(
        self, db: AsyncSession, challenge_id: uuid.UUID, code: str, ip_hash: str | None
    ) -> VerifiedSignIn:
        """Checks the code. On success the caller creates the session and commits."""
        if ip_hash:
            await self.limiter.hit(
                self._limit("otp_verify_ip", self.settings.auth_verify_ip_limit), ip_hash
            )
        challenge = await db.get(OtpChallenge, challenge_id, with_for_update=True)
        now = datetime.now(UTC)
        if (
            challenge is None
            or challenge.consumed_at is not None
            or challenge.invalidated_at is not None
            or challenge.expires_at <= now
        ):
            raise code_expired()
        if challenge.attempts >= challenge.max_attempts:
            raise attempts_exhausted(self.settings.auth_otp_resend_cooldown_seconds)

        if not constant_time_equals(self._code_hash(challenge.id, code), challenge.code_hash):
            challenge.attempts += 1
            left = challenge.max_attempts - challenge.attempts
            await db.commit()
            log.info("otp_wrong_code", challenge_id=str(challenge.id), attempts_left=left)
            if left <= 0:
                raise attempts_exhausted(self.settings.auth_otp_resend_cooldown_seconds)
            raise unprocessable(
                "code_invalid",
                "That code isn't right.",
                detail=f"{left} attempt{'s' if left != 1 else ''} left.",
            )

        # The domain may have been deactivated since the code was sent.
        match = await require_college(db, challenge.email)
        challenge.consumed_at = now
        user, created = await find_or_create_user(db, challenge.email, secret=self.secret)
        await link_identity(db, user, AuthProvider.EMAIL_OTP, challenge.email, challenge.email)
        await record_membership(
            db,
            user,
            match,
            MembershipMethod.EMAIL_OTP,
            otp_challenge_id=challenge.id,
            ip_hash=ip_hash,
        )
        record_audit(
            db,
            "auth.signed_in",
            actor_user_id=user.id,
            target_type="user",
            target_id=user.id,
            ip_hash=ip_hash,
            details={"method": "email_otp", "new_user": created},
        )
        return VerifiedSignIn(
            user=user, is_new_user=created, challenge=challenge, college=match.college
        )
