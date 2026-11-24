"""Passwordless sign-in with a one-time code sent to the student's email.

Security properties (see docs/03-engineering/build-phases/phase-04/SECURITY.md):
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

from sqlalchemy import delete, exists, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, service_unavailable, too_many_requests, unprocessable
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.core.security import constant_time_equals, keyed_hash, new_otp
from app.db.enums import AuthProvider, MembershipMethod
from app.db.models import College, CollegeVerification, OtpChallenge, User
from app.infra.email import EmailDeliveryError, EmailSender
from app.modules.auth.emails import sign_in_code_email
from app.modules.auth.reviewer import active_reviewer, record_failure, reviewer_sign_in
from app.modules.auth.reviewer import code_hash as reviewer_code_hash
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
    college: College | None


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
        # A provisioned reviewer account (auth.reviewer) holds a code that was
        # handed over rather than emailed, because a payment gateway's reviewer
        # has no college address to receive one at. Everything below is the same
        # for them: the same limits, the same single-use challenge, the same cap
        # on wrong guesses. Only where the code comes from differs.
        # The network's limit is counted first, so a script trying address
        # after address is slowed whether or not they belong to a campus. They
        # used to be refused before anything counted them.
        if ip_hash:
            await self.limiter.hit(
                self._limit("otp_start_ip", self.settings.auth_otp_ip_limit), ip_hash
            )
        reviewer = await active_reviewer(db, email)
        # Campus Crush is open to one campus at a time, so an address no campus
        # issues is refused here, on the first screen, rather than after the
        # student has waited for an email and typed six digits.
        if reviewer is None:
            await require_college(db, email)
        await self.limiter.hit(
            self._limit("otp_start_email", self.settings.auth_otp_email_limit),
            keyed_hash(self.secret, "email", email),
        )

        now = datetime.now(UTC)
        code = new_otp()
        challenge_id = uuid7()
        challenge = OtpChallenge(
            id=challenge_id,
            email=email,
            # The reviewer's code is the standing one on their grant, so the
            # challenge carries that hash instead of a freshly minted one.
            code_hash=(
                reviewer.code_hash if reviewer is not None else self._code_hash(challenge_id, code)
            ),
            expires_at=now + timedelta(seconds=self.settings.auth_otp_ttl_seconds),
            attempts=0,
            max_attempts=self.settings.auth_otp_max_attempts,
            sends=1,
            last_sent_at=now,
            ip_hash=ip_hash,
            reviewer_access_id=reviewer.id if reviewer is not None else None,
        )
        db.add(challenge)
        if reviewer is not None:
            # Nothing to send: the newer challenge supersedes older ones at once.
            await self._supersede(db, email, challenge_id, now)
            await db.commit()
            log.info("otp_sent", challenge_id=str(challenge_id), reviewer=True)
            return IssuedChallenge(challenge, now + self._cooldown())

        # The challenge is committed before the email goes, and the email goes
        # with no transaction open. Sending inside one held a pooled connection
        # for as long as SES took, so a few slow sends drained the pool for
        # everyone (AUTH-001). Older codes stay valid until this one is
        # actually on its way.
        await db.commit()
        try:
            await self._deliver(email, code)
        except Exception:
            # Never sent, so never usable: removed, leaving things as they were.
            await db.execute(delete(OtpChallenge).where(OtpChallenge.id == challenge_id))
            await db.commit()
            raise
        await self._supersede(db, email, challenge_id, now)
        await db.commit()
        log.info("otp_sent", challenge_id=str(challenge_id), reviewer=False)
        return IssuedChallenge(challenge, now + self._cooldown())

    @staticmethod
    async def _supersede(db: AsyncSession, email: str, newest_id: uuid.UUID, now: datetime) -> None:
        """A newer code cancels every older one for the address."""
        await db.execute(
            update(OtpChallenge)
            .where(
                OtpChallenge.email == email,
                OtpChallenge.id != newest_id,
                OtpChallenge.consumed_at.is_(None),
                OtpChallenge.invalidated_at.is_(None),
            )
            .values(invalidated_at=now)
        )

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
        before = (
            challenge.code_hash,
            challenge.sends,
            challenge.last_sent_at,
            challenge.expires_at,
        )
        # A reviewer's code is the standing one on their grant: there is nothing
        # to mint and nowhere to send it. Asking again simply buys more time to
        # type it, which is what someone who sees no email will do.
        if challenge.reviewer_access_id is None:
            challenge.code_hash = self._code_hash(challenge.id, code)
        challenge.sends += 1
        challenge.last_sent_at = now
        challenge.expires_at = now + timedelta(seconds=self.settings.auth_otp_ttl_seconds)
        # Committed (and the row lock released) before the email goes: the
        # lock was held for as long as SES took to answer (AUTH-001). A second
        # resend meanwhile meets the cooldown this one just started.
        await db.commit()
        if challenge.reviewer_access_id is None:
            new_hash = challenge.code_hash
            try:
                await self._deliver(challenge.email, code)
            except Exception:
                # The new code never arrived, so the one they were sent stays
                # the one that works, as if this resend hadn't happened.
                code_hash, sends, last_sent_at, expires_at = before
                await db.execute(
                    update(OtpChallenge)
                    .where(OtpChallenge.id == challenge.id, OtpChallenge.code_hash == new_hash)
                    .values(
                        code_hash=code_hash,
                        sends=sends,
                        last_sent_at=last_sent_at,
                        expires_at=expires_at,
                    )
                )
                await db.commit()
                raise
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

        offered = (
            reviewer_code_hash(self.secret, challenge.reviewer_access_id, code)
            if challenge.reviewer_access_id is not None
            else self._code_hash(challenge.id, code)
        )
        if not constant_time_equals(offered, challenge.code_hash):
            challenge.attempts += 1
            left = challenge.max_attempts - challenge.attempts
            if challenge.reviewer_access_id is not None:
                # A granted code outlives its challenge, so wrong guesses are
                # counted against the grant as well, and enough of them end it.
                await record_failure(db, challenge.reviewer_access_id)
            await db.commit()
            log.info("otp_wrong_code", challenge_id=str(challenge.id), attempts_left=left)
            if left <= 0:
                raise attempts_exhausted(self.settings.auth_otp_resend_cooldown_seconds)
            raise unprocessable(
                "code_invalid",
                "That code isn't right.",
                detail=f"{left} attempt{'s' if left != 1 else ''} left.",
            )

        if challenge.reviewer_access_id is not None:
            return await self._reviewer_signed_in(db, challenge, now, ip_hash)

        # Asked again here, not trusted from when the code was sent: a campus
        # can be closed, or its domain deactivated, while a code is in flight.
        match = await require_college(db, challenge.email)
        challenge.consumed_at = now
        user, created = await find_or_create_user(db, challenge.email)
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
            details={"method": "email_otp", "new_user": created, "college": match.college.slug},
        )
        return VerifiedSignIn(
            user=user, is_new_user=created, challenge=challenge, college=match.college
        )

    async def _reviewer_signed_in(
        self,
        db: AsyncSession,
        challenge: OtpChallenge,
        now: datetime,
        ip_hash: str | None,
    ) -> VerifiedSignIn:
        """The code was right and belongs to a reviewer grant.

        The grant is read again here rather than trusted from when the code was
        issued, so revoking one takes effect immediately — even against a code
        already on a reviewer's screen. There is no college check and no
        membership to record: the account was given both when it was
        provisioned, by an operator who is named in the audit log.
        """
        assert challenge.reviewer_access_id is not None
        found = await reviewer_sign_in(db, challenge.reviewer_access_id)
        if found is None:
            raise code_expired()
        access, user, college = found
        challenge.consumed_at = now
        access.last_used_at = now
        access.uses += 1
        access.failed_attempts = 0  # the right code clears the guessing count
        user.last_login_at = now
        record_audit(
            db,
            "auth.signed_in",
            actor_user_id=user.id,
            target_type="user",
            target_id=user.id,
            ip_hash=ip_hash,
            details={"method": "reviewer_code", "new_user": False, "granted_by": access.granted_by},
        )
        log.info("reviewer_signed_in", access_id=str(access.id))
        return VerifiedSignIn(user=user, is_new_user=False, challenge=challenge, college=college)


# --- housekeeping ------------------------------------------------------------------------------

#: A code is useful for minutes; its row (an address and a hashed network) is
#: kept a week for tracing abuse, then deleted. One a college verification
#: points at stays: it is that record's proof of the address.
KEEP_CHALLENGES = timedelta(days=7)
PRUNE_CHUNK = 5000


async def prune_challenges(db: AsyncSession) -> int:
    """Deletes sign-in challenges that expired over ``KEEP_CHALLENGES`` ago."""

    old = (
        select(OtpChallenge.id)
        .where(
            OtpChallenge.expires_at < datetime.now(UTC) - KEEP_CHALLENGES,
            ~exists().where(CollegeVerification.otp_challenge_id == OtpChallenge.id),
        )
        .limit(PRUNE_CHUNK)
        .scalar_subquery()
    )
    deleted = await db.execute(
        delete(OtpChallenge).where(OtpChallenge.id.in_(old)).returning(OtpChallenge.id)
    )
    count = len(deleted.all())
    await db.commit()
    return count
