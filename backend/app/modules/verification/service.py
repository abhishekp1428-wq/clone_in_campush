"""Starting human checks and judging them one photo at a time.

Rules:
* Only a verified college member can start a check (router dependency), and
  only while not yet human-verified.
* Starts are rate limited per student.
* The server picks the moves and keeps them to itself. The phone sends the
  photo looking straight at the camera (step 0); only then is the first move
  revealed. Each move's photo must arrive within ``MOVE_SECONDS`` of the move
  being revealed, and only then is the next one revealed. So nothing made
  before the check (a recording, a prepared photo) can know what to show.
* Each photo is judged as it arrives. A photo that fails ends the check there;
  the last one passing ends it with the whole-check judgement (a live face, not
  a picture of one). Nobody learns more than the next move.
* A session belongs to the student who started it; any other student gets a
  404. The phone never reports a result: the server judges, records the
  decision, and asking again returns the recorded decision, so a session can't
  be replayed, re-decided or attached to someone else.
* Photos are read and dropped. What each showed (``providers.Frame``) waits in
  Valkey until the decision, at most ``SESSION_TTL``, then is deleted.
* One photo per session is read at a time: a second request while one is being
  judged is told to wait, and steps are rate limited per student.
* ``human_verified_at`` is set only by a passed check. College verification is
  separate.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, conflict, not_found, service_unavailable
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import LivenessStatus
from app.db.models import LivenessSession, User
from app.modules.verification.challenges import Challenge, pick_challenges
from app.modules.verification.faces import FrameError
from app.modules.verification.providers import Frame, LivenessChecker, digest_of

log = get_logger(__name__)

# Three moves take well under a minute; this leaves room for a slow phone.
SESSION_TTL = timedelta(minutes=3)
# From a move being revealed to its photo arriving: the phone gives the student
# 12 seconds for the move, and the photo still has to travel.
MOVE_SECONDS = 25
# How long one request may hold a session while its photo is read.
JUDGING_SECONDS = 30
# Photos sent per student per hour (a check is four, so this is many retries).
STEP_LIMIT = Limit("liveness_step", 240, 3600)

Outcome = Literal["next", "succeeded", "failed", "expired"]
_OUTCOME: dict[LivenessStatus, Outcome] = {
    LivenessStatus.SUCCEEDED: "succeeded",
    LivenessStatus.FAILED: "failed",
    LivenessStatus.EXPIRED: "expired",
}


def _judging_key(session_id: uuid.UUID) -> str:
    return f"liveness:judging:{session_id}"


def _progress_key(session_id: uuid.UUID) -> str:
    return f"liveness:progress:{session_id}"


def _in_progress() -> AppError:
    return AppError(
        409, "liveness_in_progress", "Still checking. Try again in a moment.", retry_after=1
    )


def _unavailable() -> AppError:
    return service_unavailable("liveness_unavailable", "The check isn't responding. Try again.")


@dataclass(frozen=True)
class StepResult:
    """``next``: show ``move`` and send its photo as step ``step``. Otherwise decided."""

    status: Outcome
    human_verified: bool
    move: Challenge | None = None
    step: int | None = None
    reason: str | None = None


@dataclass
class _Progress:
    frames: list[Frame]
    # When the move now being waited for was revealed (epoch seconds).
    shown_at: float

    def dump(self) -> str:
        return json.dumps(
            {"frames": [frame.to_json() for frame in self.frames], "shownAt": self.shown_at}
        )

    @classmethod
    def load(cls, raw: str | bytes | None) -> _Progress | None:
        if raw is None:
            return None
        data = json.loads(raw)
        return cls([Frame.from_json(item) for item in data["frames"]], float(data["shownAt"]))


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
    # Each check runs the face models on the server, so a failure here must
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


async def take_step(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    step: int,
    photo: bytes,
    checker: LivenessChecker,
    limiter: RateLimiter,
    ip_hash: str | None,
) -> StepResult:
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
        return _decided(session, user)

    await limiter.hit(STEP_LIMIT, str(user_id))
    moves = [Challenge(move) for move in session.challenges]
    # Read now: the session is expired by the rollback below.
    expires_at = session.expires_at
    redis = limiter.client
    if datetime.now(UTC) > expires_at:
        return await _decide(
            db, redis, user_id, session_id, LivenessStatus.EXPIRED, "expired", ip_hash
        )

    try:
        claimed = bool(await redis.set(_judging_key(session_id), "1", nx=True, ex=JUDGING_SECONDS))
    except RedisError as exc:
        raise _unavailable() from exc
    if not claimed:
        raise _in_progress()
    try:
        try:
            progress = _Progress.load(await redis.get(_progress_key(session_id)))
        except RedisError as exc:
            raise _unavailable() from exc
        progress = progress or _Progress([], time.time())
        expected = len(progress.frames)
        if step < expected:
            # This photo was already accepted (the answer got lost on the way
            # back): say again what comes next, without moving the clock.
            return StepResult("next", False, moves[expected - 1], expected)
        if step > expected:
            raise conflict("liveness_out_of_order", "That step isn't next. Start a new check.")
        if expected > 0 and time.time() - progress.shown_at > MOVE_SECONDS:
            return await _decide(
                db, redis, user_id, session_id, LivenessStatus.FAILED, "too_slow", ip_hash
            )

        move = moves[expected - 1] if expected > 0 else None
        straight = progress.frames[0] if progress.frames else None
        if any(frame.digest == digest_of(photo) for frame in progress.frames):
            reason: str | None = "bad_frames"
        else:
            # The photo is read with no transaction open: it takes a moment of
            # CPU, and row locks shouldn't be held across it.
            await db.rollback()
            try:
                frame = await checker.read(photo)
            except FrameError:
                reason = "bad_frames"
            else:
                reason = checker.step_problem(move, straight, frame)
                if reason is None:
                    progress.frames.append(frame)
        if reason is not None:
            return await _decide(
                db, redis, user_id, session_id, LivenessStatus.FAILED, reason, ip_hash
            )

        if len(progress.frames) == len(moves) + 1:
            reason = checker.final_problem(progress.frames)
            _log_scores(progress.frames, reason)
            status = LivenessStatus.SUCCEEDED if reason is None else LivenessStatus.FAILED
            return await _decide(db, redis, user_id, session_id, status, reason, ip_hash)

        progress.shown_at = time.time()
        ttl = max(1, int((expires_at - datetime.now(UTC)).total_seconds()) + 60)
        try:
            await redis.set(_progress_key(session_id), progress.dump(), ex=ttl)
        except RedisError as exc:
            raise _unavailable() from exc
        step_now = len(progress.frames)
        return StepResult("next", False, moves[step_now - 1], step_now)
    finally:
        try:
            await redis.delete(_judging_key(session_id))
        except RedisError:
            log.warning("liveness_claim_not_released")  # it lapses on its own


def _log_scores(frames: list[Frame], reason: str | None) -> None:
    """The live scores, for tuning the line on real phones. Numbers only."""
    scores = [round(frame.real, 3) if frame.real is not None else None for frame in frames]
    log.info("liveness_scores", real=scores, reason=reason)


def _decided(session: LivenessSession, user: User) -> StepResult:
    return StepResult(
        _OUTCOME[session.status],
        user.human_verified_at is not None,
        reason=session.failure_reason,
    )


async def _decide(
    db: AsyncSession,
    redis: Redis,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    status: LivenessStatus,
    reason: str | None,
    ip_hash: str | None,
) -> StepResult:
    try:
        return await _record(db, user_id, session_id, status, reason, ip_hash)
    finally:
        try:
            await redis.delete(_progress_key(session_id))
        except RedisError:
            log.warning("liveness_progress_not_deleted")  # it lapses with the session


async def _record(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    status: LivenessStatus,
    reason: str | None,
    ip_hash: str | None,
) -> StepResult:
    mine = (LivenessSession.id == session_id, LivenessSession.user_id == user_id)

    session = await db.scalar(select(LivenessSession).where(*mine).with_for_update())
    user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
    if session is None or user is None:
        raise not_found("liveness_session_not_found", "That verification session doesn't exist.")
    if session.status is not LivenessStatus.CREATED:
        # Decided by another request while this photo was judged.
        return _decided(session, user)

    session.status = status
    session.failure_reason = reason
    session.completed_at = datetime.now(UTC)
    if status is LivenessStatus.SUCCEEDED and user.human_verified_at is None:
        user.human_verified_at = session.completed_at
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
    return _decided(session, user)
