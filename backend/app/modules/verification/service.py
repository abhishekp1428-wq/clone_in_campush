"""Starting and deciding human checks.

Rules:
* Only a verified college member can start a check (router dependency), and
  only while not yet human-verified.
* Starts are rate limited per student.
* The server picks the moves. A session belongs to the student who started it;
  any other student gets a 404.
* The phone never reports a result. It sends the photos once, the server judges
  them and records the decision, and the photos are dropped. Asking again
  returns the recorded decision, so a session can't be replayed, re-decided or
  attached to someone else.
* A session must be finished within ``SESSION_TTL`` of starting.
* A session's photos are read once at a time: a second request for the same
  session while the first is being judged is told to wait, and results are
  rate limited per student, so nobody can queue up the face model's time.
* ``human_verified_at`` is set only by a passed check. College verification is
  separate.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.crypto import FieldCipher
from app.core.errors import AppError, conflict, not_found, service_unavailable
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import LivenessStatus
from app.db.models import LivenessSession, User
from app.modules.faces import references as face_references
from app.modules.faces.matcher import FaceMatcher
from app.modules.verification.challenges import Challenge, pick_challenges
from app.modules.verification.providers import LivenessChecker

log = get_logger(__name__)

# Three moves take well under a minute; this leaves room for a slow phone.
SESSION_TTL = timedelta(minutes=3)
# How long one request may hold a session while its photos are read.
JUDGING_SECONDS = 60
# Results asked for per student per hour (each check needs one, a retry two).
RESULT_LIMIT = Limit("liveness_result", 60, 3600)


def _judging_key(session_id: uuid.UUID) -> str:
    return f"liveness:judging:{session_id}"


def _in_progress() -> AppError:
    return AppError(
        409, "liveness_in_progress", "Still checking. Try again in a moment.", retry_after=1
    )


@dataclass(frozen=True)
class Decision:
    status: LivenessStatus
    reason: str | None
    human_verified: bool


async def start_check(
    db: AsyncSession,
    user_id: uuid.UUID,
    checker: LivenessChecker,
    limiter: RateLimiter,
    settings: Settings,
    ip_hash: str | None,
) -> LivenessSession:
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if user.human_verified_at is not None:
        raise conflict("already_human_verified", "You're already verified.")
    # Each check runs the face model on the server, so a failure here must
    # refuse the request rather than wave it through.
    await limiter.hit(
        Limit(
            "liveness_start",
            settings.liveness_attempt_limit,
            settings.liveness_attempt_window_seconds,
        ),
        str(user_id),
    )
    session = LivenessSession(
        id=uuid.uuid4(),
        user_id=user_id,
        provider=checker.kind,
        challenges=[move.value for move in pick_challenges()],
        status=LivenessStatus.CREATED,
        expires_at=datetime.now(UTC) + SESSION_TTL,
    )
    db.add(session)
    await db.flush()
    record_audit(
        db,
        "liveness.started",
        actor_user_id=user_id,
        target_type="liveness_session",
        target_id=session.id,
        ip_hash=ip_hash,
        details={"provider": checker.kind.value},
    )
    await db.commit()
    return session


async def decide(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    photos: list[bytes],
    checker: LivenessChecker,
    limiter: RateLimiter,
    ip_hash: str | None,
    *,
    faces: FaceMatcher | None = None,
    cipher: FieldCipher | None = None,
) -> Decision:
    # A session that cannot be found must never resolve to "verified": that is
    # a pass nobody judged, and it would attach to whoever asked.
    mine = (LivenessSession.id == session_id, LivenessSession.user_id == user_id)
    session = await db.scalar(select(LivenessSession).where(*mine))
    if session is None or session.provider != checker.kind:
        raise not_found("liveness_session_not_found", "That verification session doesn't exist.")
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "Account not found.")
    if session.status is not LivenessStatus.CREATED:  # already decided: replay the decision
        return Decision(session.status, session.failure_reason, user.human_verified_at is not None)

    await limiter.hit(RESULT_LIMIT, str(user_id))
    now = datetime.now(UTC)
    reason: str | None
    reference: bytes | None = None
    claimed = False
    if now > session.expires_at:
        status, reason = LivenessStatus.EXPIRED, "expired"
    else:
        try:
            claimed = bool(
                await limiter.client.set(_judging_key(session_id), "1", nx=True, ex=JUDGING_SECONDS)
            )
        except RedisError as exc:
            raise service_unavailable(
                "liveness_unavailable", "The check isn't responding. Try again."
            ) from exc
        if not claimed:
            raise _in_progress()
        # The photos are judged with no transaction open: reading them takes a
        # moment of CPU, and row locks shouldn't be held across it.
        moves = [Challenge(move) for move in session.challenges]
        await db.rollback()
        reason = await checker.judge(moves, photos)
        if reason is None and faces is not None:
            # The straight-on photo becomes the face profile photos are checked
            # against. It has to show one clear face to be one.
            straight = photos[0] if photos else b""
            reference = await asyncio.to_thread(faces.reference, straight)
            if reference is None:
                reason = "no_face"
        status = LivenessStatus.SUCCEEDED if reason is None else LivenessStatus.FAILED
    try:
        return await _record(
            db,
            user_id,
            session_id,
            status,
            reason,
            ip_hash,
            face=(reference, faces.name) if reference is not None and faces else None,
            cipher=cipher,
        )
    finally:
        if claimed:
            try:
                await limiter.client.delete(_judging_key(session_id))
            except RedisError:
                log.warning("liveness_claim_not_released")  # it lapses on its own


async def _record(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    status: LivenessStatus,
    reason: str | None,
    ip_hash: str | None,
    *,
    face: tuple[bytes, str] | None = None,
    cipher: FieldCipher | None = None,
) -> Decision:
    mine = (LivenessSession.id == session_id, LivenessSession.user_id == user_id)

    session = await db.scalar(select(LivenessSession).where(*mine).with_for_update())
    user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
    if session is None or user is None:
        raise not_found("liveness_session_not_found", "That verification session doesn't exist.")
    if session.status is not LivenessStatus.CREATED:
        # Decided by another request while these photos were judged.
        return Decision(session.status, session.failure_reason, user.human_verified_at is not None)

    session.status = status
    session.failure_reason = reason
    session.completed_at = datetime.now(UTC)
    if status is LivenessStatus.SUCCEEDED and user.human_verified_at is None:
        user.human_verified_at = session.completed_at
    if status is LivenessStatus.SUCCEEDED and face is not None and cipher is not None:
        await face_references.save(db, cipher, user_id, face[0], face[1])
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
