"""Starting and deciding liveness checks.

Rules:
* Only a verified college member can start a check (router dependency), and
  only while not yet human-verified.
* Starts are rate limited per student (each check costs money).
* A session belongs to the student who started it. Any other student gets a 404.
* The client never reports a result. The server asks the provider, once, and
  records the decision. Asking again returns the recorded decision, so a
  session can't be replayed, re-decided or attached to someone else.
* ``human_verified_at`` is set only by a provider success at or above
  ``LIVENESS_CONFIDENCE_THRESHOLD``. College verification is separate.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, conflict, not_found, service_unavailable
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import LivenessStatus
from app.db.models import LivenessSession, User
from app.modules.verification.providers import (
    LivenessProviderClient,
    LivenessProviderError,
    ProviderSession,
    ProviderStatus,
)

log = get_logger(__name__)

# Rekognition sessions must be started within 3 minutes of creation.
SESSION_TTL = timedelta(minutes=3)
# After that, a session the provider still reports as unfinished is given up on.
ABANDON_AFTER = timedelta(minutes=10)


def liveness_unavailable() -> AppError:
    return service_unavailable(
        "liveness_unavailable", "The verification service isn't responding. Try again."
    )


@dataclass(frozen=True)
class StartedCheck:
    session: LivenessSession
    provider: ProviderSession


@dataclass(frozen=True)
class Decision:
    status: LivenessStatus
    reason: str | None
    human_verified: bool


async def start_check(
    db: AsyncSession,
    user_id: uuid.UUID,
    provider: LivenessProviderClient,
    limiter: RateLimiter,
    settings: Settings,
    ip_hash: str | None,
) -> StartedCheck:
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if user.human_verified_at is not None:
        raise conflict("already_human_verified", "You're already verified.")
    # The attempt limit is the only thing standing between a stolen session and
    # unlimited liveness attempts against a paid provider, so a failure here
    # must refuse the request rather than wave it through.
    await limiter.hit(
        Limit(
            "liveness_start",
            settings.liveness_attempt_limit,
            settings.liveness_attempt_window_seconds,
        ),
        str(user_id),
    )
    try:
        started = await provider.create_session(user_id)
    except LivenessProviderError as exc:
        raise liveness_unavailable() from exc
    now = datetime.now(UTC)
    session = LivenessSession(
        id=uuid.uuid4(),
        user_id=user_id,
        provider=provider.kind,
        provider_session_id=started.session_id,
        status=LivenessStatus.CREATED,
        expires_at=now + SESSION_TTL,
    )
    # The session row is what the result is later checked against: without it
    # a provider success could be attached to any user, so this must persist.
    db.add(session)
    await db.flush()
    record_audit(
        db,
        "liveness.started",
        actor_user_id=user_id,
        target_type="liveness_session",
        target_id=session.id,
        ip_hash=ip_hash,
        details={"provider": provider.kind.value},
    )
    await db.commit()
    return StartedCheck(session=session, provider=started)


def _in_progress() -> AppError:
    return AppError(
        409,
        "liveness_in_progress",
        "Still checking. Try again in a moment.",
        retry_after=1,
    )


async def decide(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    provider: LivenessProviderClient,
    settings: Settings,
    ip_hash: str | None,
) -> Decision:
    # A session that cannot be found must never resolve to "verified": that is a
    # liveness pass the provider never gave, and it would attach to whoever
    # asked. Local development gets a real decision through the `local_dev`
    # provider, which walks this same path and writes the same rows.
    mine = (LivenessSession.id == session_id, LivenessSession.user_id == user_id)
    session = await db.scalar(select(LivenessSession).where(*mine))
    if session is None or session.provider != provider.kind:
        raise not_found("liveness_session_not_found", "That verification session doesn't exist.")
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if session.status is not LivenessStatus.CREATED:  # already decided: replay the decision
        return Decision(session.status, session.failure_reason, user.human_verified_at is not None)

    # The provider is asked with no transaction open: holding the student's and
    # the session's row locks across a network call to AWS kept them, and a
    # pooled connection, for as long as AWS took to answer.
    provider_session_id = session.provider_session_id
    await db.rollback()
    try:
        result = await provider.get_result(provider_session_id)
    except LivenessProviderError as exc:
        raise liveness_unavailable() from exc

    session = await db.scalar(select(LivenessSession).where(*mine).with_for_update())
    user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
    if session is None or user is None:
        raise not_found("liveness_session_not_found", "That verification session doesn't exist.")
    if session.status is not LivenessStatus.CREATED:
        # Decided by another request while the provider was asked.
        return Decision(session.status, session.failure_reason, user.human_verified_at is not None)

    now = datetime.now(UTC)
    if result.status in (ProviderStatus.CREATED, ProviderStatus.IN_PROGRESS):
        if now < session.expires_at + ABANDON_AFTER:
            raise _in_progress()
        status, reason = LivenessStatus.EXPIRED, "abandoned"
    elif result.status is ProviderStatus.EXPIRED:
        status, reason = LivenessStatus.EXPIRED, "expired"
    elif result.status is ProviderStatus.FAILED:
        status, reason = LivenessStatus.FAILED, "provider_failed"
    elif (result.confidence or 0.0) >= settings.liveness_confidence_threshold:
        status, reason = LivenessStatus.SUCCEEDED, None
    else:
        status, reason = LivenessStatus.FAILED, "low_confidence"

    session.status = status
    session.failure_reason = reason
    session.completed_at = now
    if result.confidence is not None:
        session.confidence = Decimal(f"{result.confidence:.2f}")
    if status is LivenessStatus.SUCCEEDED and user.human_verified_at is None:
        user.human_verified_at = now
    record_audit(
        db,
        "liveness.passed" if status is LivenessStatus.SUCCEEDED else "liveness.not_passed",
        actor_user_id=user_id,
        target_type="liveness_session",
        target_id=session.id,
        ip_hash=ip_hash,
        details={"status": status.value, "reason": reason},
    )
    await db.commit()
    log.info("liveness_decided", status=status.value, reason=reason)
    return Decision(status, reason, user.human_verified_at is not None)
