"""The human check: who can start one, how the server decides, and what can't be forged."""

from __future__ import annotations

import base64
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import AuditLog, LivenessSession, User
from app.modules.auth.sessions import create_session
from app.modules.verification.faces import FaceReading, FrameError
from tests.auth.conftest import AuthHarness, open_harness
from tests.db.factories import make_user
from tests.verification.conftest import STRAIGHT, ScriptedReader, passing, scripted_checker

pytestmark = pytest.mark.integration

START = "/v1/verification/liveness/sessions"


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


def _result_url(session_id: str) -> str:
    return f"{START}/{session_id}/result"


async def _start(auth: AuthHarness) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post(START)
    return response.status_code, response.json()


def _photos(count: int) -> list[str]:
    return [base64.b64encode(f"photo-{n}".encode()).decode() for n in range(count)]


async def _decide(
    auth: AuthHarness, session_id: str, photos: list[str] | None = None
) -> tuple[int, dict[str, Any]]:
    body = {"photos": _photos(4) if photos is None else photos}
    response = await auth.client.post(_result_url(session_id), json=body)
    return response.status_code, response.json()


def _checking(auth: AuthHarness, *readings: FaceReading | Exception) -> ScriptedReader:
    """The app judges with the real checker, reading faces from these readings."""
    checker, reader = scripted_checker(*readings)
    auth.app.state.liveness_checker = checker
    return reader


async def _start_judged(auth: AuthHarness) -> dict[str, Any]:
    """Starts a check whose face readings show exactly the moves the server asked for."""
    reader = _checking(auth)
    status, session = await _start(auth)
    assert status == 201
    reader.readings.extend(passing(session["challenges"]))
    return session


# --- who can start -----------------------------------------------------------------


async def test_a_check_needs_a_session(auth: AuthHarness) -> None:
    status, body = await _start(auth)
    assert (status, body["code"]) == (401, "unauthenticated")


async def test_a_check_needs_a_verified_college(auth: AuthHarness) -> None:
    # An account from before college verification: signed in, no membership.
    user = await make_user(auth.db, email=_email())
    token = create_session(auth.db, user.id, auth.app.state.settings, user_agent=None, ip_hash=None)
    await auth.db.commit()
    auth.client.cookies.set("cc_session", token)
    status, body = await _start(auth)
    assert (status, body["code"]) == (403, "college_verification_required")


async def test_a_check_needs_the_app_origin(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    response = await auth.client.post(START, headers={"Origin": "https://evil.example"})
    assert response.status_code == 403


# --- the local development checker, end to end ----------------------------------------


async def test_local_check_verifies_the_student(auth: AuthHarness) -> None:
    signed_in = await auth.sign_in(_email())
    assert signed_in["user"]["humanVerified"] is False

    status, session = await _start(auth)
    assert status == 201
    assert session["provider"] == "local_dev"
    assert 170 <= session["expiresInSeconds"] <= 180

    status, decision = await _decide(auth, session["id"], photos=[])
    assert status == 200
    assert decision == {"status": "succeeded", "reason": None, "humanVerified": True}

    assert (await auth.client.get("/v1/auth/session")).json()["user"]["humanVerified"] is True
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is True
    user = await auth.db.scalar(select(User))
    assert user is not None
    assert user.human_verified_at is not None
    audit = set((await auth.db.scalars(select(AuditLog.action))).all())
    assert {"liveness.started", "liveness.passed"} <= audit


async def test_a_verified_student_cant_start_another_check(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _, session = await _start(auth)
    await _decide(auth, session["id"], photos=[])
    status, body = await _start(auth)
    assert (status, body["code"]) == (409, "already_human_verified")


# --- the moves ----------------------------------------------------------------------------


async def test_the_server_picks_three_different_moves_and_keeps_them(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    seen: set[tuple[str, ...]] = set()
    for _ in range(8):
        _, session = await _start(auth)
        moves = session["challenges"]
        assert session["provider"] == "face_challenge"
        assert len(moves) == len(set(moves)) == 3
        assert set(moves) <= {"turn_left", "turn_right", "blink", "smile"}
        seen.add(tuple(moves))
        stored = await auth.db.scalar(
            select(LivenessSession).where(LivenessSession.id == uuid.UUID(session["id"]))
        )
        assert stored is not None
        assert stored.challenges == moves
    assert len(seen) > 1  # random, not a fixed list


async def test_photos_showing_the_moves_verify_the_student(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    session = await _start_judged(auth)
    reader: ScriptedReader = auth.app.state.liveness_checker.reader
    status, decision = await _decide(auth, session["id"])
    assert status == 200
    assert decision == {"status": "succeeded", "reason": None, "humanVerified": True}
    assert reader.read_photos == [f"photo-{n}".encode() for n in range(4)]
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is True


async def test_a_move_that_wasnt_made_fails_then_a_new_check_can_pass(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, first = await _start(auth)
    reader.readings.extend([STRAIGHT, STRAIGHT, STRAIGHT, STRAIGHT])  # never moved
    _, decision = await _decide(auth, first["id"])
    assert decision == {"status": "failed", "reason": "move_not_seen", "humanVerified": False}

    _, second = await _start(auth)
    reader.readings.extend(passing(second["challenges"]))
    _, decision = await _decide(auth, second["id"])
    assert decision["humanVerified"] is True


@pytest.mark.parametrize("count", [0, 3])
async def test_the_wrong_number_of_photos_fails(auth: AuthHarness, count: int) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    _, decision = await _decide(auth, session["id"], photos=_photos(count))
    assert (decision["status"], decision["reason"]) == ("failed", "bad_frames")


async def test_the_same_photo_sent_twice_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, session = await _start(auth)
    _, decision = await _decide(auth, session["id"], photos=_photos(1) * 4)
    assert (decision["status"], decision["reason"]) == ("failed", "bad_frames")
    assert reader.read_photos == []


async def test_a_photo_that_isnt_a_jpeg_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, session = await _start(auth)
    reader.readings.extend([STRAIGHT, FrameError("not a JPEG")])
    _, decision = await _decide(auth, session["id"])
    assert (decision["status"], decision["reason"]) == ("failed", "bad_frames")


async def test_photos_that_arent_base64_are_refused_and_leave_the_check_open(
    auth: AuthHarness,
) -> None:
    await auth.sign_in(_email())
    session = await _start_judged(auth)
    status, body = await _decide(auth, session["id"], photos=["not base64!", *_photos(3)])
    assert (status, body["code"]) == (422, "invalid_photo")
    _, decision = await _decide(auth, session["id"])
    assert decision["status"] == "succeeded"


async def test_too_many_or_too_large_photos_are_refused(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    status, _ = await _decide(auth, session["id"], photos=_photos(5))
    assert status == 422
    status, _ = await _decide(auth, session["id"], photos=["A" * 400_004, *_photos(3)])
    assert status == 422


async def test_a_late_check_expires_without_reading_the_photos(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    session = await _start_judged(auth)
    reader: ScriptedReader = auth.app.state.liveness_checker.reader
    await auth.db.execute(
        update(LivenessSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    _, decision = await _decide(auth, session["id"])
    assert decision == {"status": "expired", "reason": "expired", "humanVerified": False}
    assert reader.read_photos == []


# --- replay, reuse, forgery ------------------------------------------------------------------


async def test_a_decision_is_final_and_replays_identically(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, session = await _start(auth)
    reader.readings.extend([STRAIGHT] * 4)
    first = await _decide(auth, session["id"])
    # Even if the photos would now pass, the recorded failure stands.
    reader.readings.extend(passing(session["challenges"]))
    second = await _decide(auth, session["id"])
    assert first == second
    assert len(reader.read_photos) == 4
    assert (
        await auth.db.scalar(
            select(func.count())
            .select_from(AuditLog)
            .where(AuditLog.action == "liveness.not_passed")
        )
        == 1
    )


async def test_another_students_session_cant_be_used(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    owners_session = await _start_judged(auth)

    auth.client.cookies.clear()
    await auth.sign_in(_email())  # a different student
    status, body = await _decide(auth, owners_session["id"])
    assert (status, body["code"]) == (404, "liveness_session_not_found")


async def test_unknown_sessions_are_not_found(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    status, _ = await _decide(auth, str(uuid.uuid4()))
    assert status == 404


async def test_a_forged_client_result_changes_nothing(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, session = await _start(auth)
    reader.readings.extend([FaceReading(faces=0)] * 4)
    # The endpoint takes photos, not a verdict: a body claiming one is refused.
    response = await auth.client.post(
        _result_url(session["id"]),
        json={"photos": _photos(4), "status": "succeeded", "humanVerified": True},
    )
    assert response.status_code == 422
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is False
    # The photos alone are judged on their own.
    _, decision = await _decide(auth, session["id"])
    assert decision == {"status": "failed", "reason": "no_face", "humanVerified": False}


async def test_sessions_from_another_checker_are_not_decided(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _, session = await _start(auth)  # local_dev
    _checking(auth)  # the app now judges faces
    status, _ = await _decide(auth, session["id"])
    assert status == 404


async def test_the_face_model_is_served_for_the_phone(auth: AuthHarness) -> None:
    response = await auth.client.get("/v1/verification/liveness/face-model")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=604800"
    assert len(response.content) > 1_000_000


@pytest.fixture
async def limited(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine, liveness_attempt_limit=2):
        yield harness


async def test_starts_are_rate_limited_per_student(limited: AuthHarness) -> None:
    await limited.sign_in(_email())
    _checking(limited)
    for _ in range(2):
        status, _ = await _start(limited)
        assert status == 201
    status, body = await _start(limited)
    assert (status, body["code"]) == (429, "rate_limited")


async def test_a_session_already_being_judged_is_told_to_wait(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    session = await _start_judged(auth)
    reader: ScriptedReader = auth.app.state.liveness_checker.reader
    redis = auth.app.state.rate_limiter.client
    key = f"liveness:judging:{session['id']}"
    await redis.set(key, "1", ex=60)  # another request is reading this check's photos
    response = await auth.client.post(_result_url(session["id"]), json={"photos": _photos(4)})
    assert response.status_code == 409
    assert response.json()["code"] == "liveness_in_progress"
    assert reader.read_photos == []

    await redis.delete(key)
    _, decision = await _decide(auth, session["id"])
    assert decision["status"] == "succeeded"
    assert await redis.exists(key) == 0  # let go once decided
