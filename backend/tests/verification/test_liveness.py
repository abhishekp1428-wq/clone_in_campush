"""The human check: who can start one, how the server judges it step by step, and what
can't be forged."""

from __future__ import annotations

import base64
import json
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
from app.modules.verification.providers import FaceChallengeChecker
from tests.auth.conftest import AuthHarness, open_harness
from tests.db.factories import make_user
from tests.verification.conftest import (
    DONE,
    STRAIGHT,
    ScriptedMatcher,
    ScriptedReader,
    ScriptedSpoof,
    scripted_checker,
)

pytestmark = pytest.mark.integration

START = "/v1/verification/liveness/sessions"
ALL_MOVES = {"turn_left", "turn_right", "blink", "smile", "look_up", "look_down", "open_mouth"}


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


def _step_url(session_id: str) -> str:
    return f"{START}/{session_id}/steps"


def _photo(step: int) -> str:
    return base64.b64encode(f"photo-{step}".encode()).decode()


async def _start(auth: AuthHarness) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post(START)
    return response.status_code, response.json()


async def _step(
    auth: AuthHarness, session_id: str, step: int, photo: str | None = None
) -> tuple[int, dict[str, Any]]:
    body = {"step": step, "photo": _photo(step) if photo is None else photo}
    response = await auth.client.post(_step_url(session_id), json=body)
    return response.status_code, response.json()


def _checking(auth: AuthHarness, *readings: FaceReading | Exception) -> ScriptedReader:
    """The app judges with the real checker, reading faces from these readings."""
    checker, reader = scripted_checker(*readings)
    auth.app.state.liveness_checker = checker
    return reader


def _checker(auth: AuthHarness) -> FaceChallengeChecker:
    checker: FaceChallengeChecker = auth.app.state.liveness_checker
    return checker


async def _stored_moves(auth: AuthHarness, session_id: str) -> list[str]:
    stored = await auth.db.scalar(
        select(LivenessSession).where(LivenessSession.id == uuid.UUID(session_id))
    )
    assert stored is not None
    return list(stored.challenges)


async def _run(auth: AuthHarness, session_id: str) -> dict[str, Any]:
    """Does the whole check, showing each move as it's revealed. Returns the last answer."""
    reader: ScriptedReader = _checker(auth).reader  # type: ignore[assignment]
    reader.readings.append(STRAIGHT)
    _, answer = await _step(auth, session_id, 0)
    while answer["status"] == "next":
        reader.readings.append(DONE[answer["move"]])
        _, answer = await _step(auth, session_id, answer["step"])
    return answer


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
    assert session["moves"] == 3
    assert 170 <= session["expiresInSeconds"] <= 180

    for step in range(3):
        status, answer = await _step(auth, session["id"], step)
        assert status == 200
        assert (answer["status"], answer["step"]) == ("next", step + 1)
    status, decision = await _step(auth, session["id"], 3)
    assert decision == {
        "status": "succeeded",
        "move": None,
        "step": None,
        "reason": None,
        "humanVerified": True,
    }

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
    for step in range(4):
        await _step(auth, session["id"], step)
    status, body = await _start(auth)
    assert (status, body["code"]) == (409, "already_human_verified")


# --- the moves ----------------------------------------------------------------------------


async def test_the_server_picks_three_of_seven_moves_and_reveals_none(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    seen: set[tuple[str, ...]] = set()
    for _ in range(12):
        _, session = await _start(auth)
        assert session["provider"] == "face_challenge"
        assert "challenges" not in session
        moves = await _stored_moves(auth, session["id"])
        assert len(moves) == len(set(moves)) == 3
        assert set(moves) <= ALL_MOVES
        seen.add(tuple(moves))
    assert len(seen) > 1  # random, not a fixed list


async def test_each_move_is_revealed_only_after_the_last_photo(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth)
    _, session = await _start(auth)
    moves = await _stored_moves(auth, session["id"])

    reader.readings.append(STRAIGHT)
    _, answer = await _step(auth, session["id"], 0)
    assert (answer["status"], answer["move"], answer["step"]) == ("next", moves[0], 1)
    for step, move in enumerate(moves[1:], start=1):
        reader.readings.append(DONE[moves[step - 1]])
        _, answer = await _step(auth, session["id"], step)
        assert (answer["status"], answer["move"], answer["step"]) == ("next", move, step + 1)
    reader.readings.append(DONE[moves[-1]])
    _, decision = await _step(auth, session["id"], 3)
    assert (decision["status"], decision["humanVerified"]) == ("succeeded", True)
    assert reader.read_photos == [f"photo-{n}".encode() for n in range(4)]
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is True


@pytest.mark.parametrize("move", sorted(ALL_MOVES))
async def test_every_move_can_be_seen(auth: AuthHarness, move: str) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    await auth.db.execute(
        update(LivenessSession).values(challenges=[move, *sorted(ALL_MOVES - {move})[:2]])
    )
    await auth.db.commit()
    assert (await _run(auth, session["id"]))["status"] == "succeeded"


async def test_a_move_that_wasnt_made_ends_the_check_there(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, STRAIGHT, STRAIGHT)  # never moved
    _, first = await _start(auth)
    await _step(auth, first["id"], 0)
    _, decision = await _step(auth, first["id"], 1)
    assert (decision["status"], decision["reason"]) == ("failed", "move_not_seen")
    status, again = await _step(auth, first["id"], 2)
    assert (status, again["status"]) == (200, "failed")  # the decision stands
    assert len(reader.read_photos) == 2

    _, second = await _start(auth)
    assert (await _run(auth, second["id"]))["humanVerified"] is True


async def test_the_first_photo_has_to_look_straight_at_the_camera(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth, DONE["turn_left"])
    _, session = await _start(auth)
    _, decision = await _step(auth, session["id"], 0)
    assert (decision["status"], decision["reason"]) == ("failed", "not_straight")


async def test_a_different_person_in_a_later_photo_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    matcher: ScriptedMatcher = _checker(auth).matcher  # type: ignore[assignment]
    matcher.people[b"photo-2"] = b"somebody else"
    _, session = await _start(auth)
    decision = await _run(auth, session["id"])
    assert (decision["status"], decision["reason"]) == ("failed", "not_same_person")


async def test_a_face_the_describer_cant_read_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    matcher: ScriptedMatcher = _checker(auth).matcher  # type: ignore[assignment]
    matcher.people[b"photo-0"] = None
    _, session = await _start(auth)
    decision = await _run(auth, session["id"])
    assert (decision["status"], decision["reason"]) == ("failed", "no_face")


async def test_a_face_shown_on_a_screen_or_paper_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    spoof: ScriptedSpoof = _checker(auth).spoof  # type: ignore[assignment]
    spoof.score = 0.05
    _, session = await _start(auth)
    decision = await _run(auth, session["id"])
    assert (decision["status"], decision["reason"]) == ("failed", "not_live")


async def test_one_doubtful_photo_among_live_ones_still_passes(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    spoof: ScriptedSpoof = _checker(auth).spoof  # type: ignore[assignment]
    spoof.scores[b"photo-2"] = 0.1  # the average is what counts
    _, session = await _start(auth)
    assert (await _run(auth, session["id"]))["status"] == "succeeded"


async def test_the_same_photo_sent_twice_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, STRAIGHT)
    _, session = await _start(auth)
    await _step(auth, session["id"], 0)
    _, decision = await _step(auth, session["id"], 1, photo=_photo(0))
    assert (decision["status"], decision["reason"]) == ("failed", "bad_frames")
    assert len(reader.read_photos) == 1


async def test_a_photo_that_isnt_a_jpeg_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth, FrameError("not a JPEG"))
    _, session = await _start(auth)
    _, decision = await _step(auth, session["id"], 0)
    assert (decision["status"], decision["reason"]) == ("failed", "bad_frames")


async def test_photos_that_arent_base64_are_refused_and_leave_the_check_open(
    auth: AuthHarness,
) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    status, body = await _step(auth, session["id"], 0, photo="not base64!")
    assert (status, body["code"]) == (422, "invalid_photo")
    assert (await _run(auth, session["id"]))["status"] == "succeeded"


async def test_too_large_photos_are_refused(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    status, _ = await _step(auth, session["id"], 0, photo="A" * 400_004)
    assert status == 422


async def test_steps_go_in_order_and_a_resent_step_says_again_what_is_next(
    auth: AuthHarness,
) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, STRAIGHT)
    _, session = await _start(auth)
    status, body = await _step(auth, session["id"], 1)
    assert (status, body["code"]) == (409, "liveness_out_of_order")

    _, first = await _step(auth, session["id"], 0)
    _, resent = await _step(auth, session["id"], 0)  # the answer was lost on the way
    assert resent == first
    assert len(reader.read_photos) == 1  # not read again


async def test_a_move_photo_that_comes_too_late_fails(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, STRAIGHT)
    _, session = await _start(auth)
    _, answer = await _step(auth, session["id"], 0)
    redis = auth.app.state.rate_limiter.client
    key = f"liveness:progress:{session['id']}"
    progress = json.loads(await redis.get(key))
    progress["shownAt"] -= 60  # revealed a minute ago
    await redis.set(key, json.dumps(progress))

    reader.readings.append(DONE[answer["move"]])
    _, decision = await _step(auth, session["id"], 1)
    assert (decision["status"], decision["reason"]) == ("failed", "too_slow")
    assert len(reader.read_photos) == 1


async def test_a_late_check_expires_without_reading_the_photo(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, STRAIGHT)
    _, session = await _start(auth)
    await auth.db.execute(
        update(LivenessSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    _, decision = await _step(auth, session["id"], 0)
    assert (decision["status"], decision["reason"], decision["humanVerified"]) == (
        "expired",
        "expired",
        False,
    )
    assert reader.read_photos == []


async def test_nothing_about_the_faces_is_kept_after_the_decision(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth)
    _, session = await _start(auth)
    redis = auth.app.state.rate_limiter.client
    reader: ScriptedReader = _checker(auth).reader  # type: ignore[assignment]
    reader.readings.append(STRAIGHT)
    await _step(auth, session["id"], 0)
    assert await redis.exists(f"liveness:progress:{session['id']}") == 1  # while it runs
    reader.readings.append(STRAIGHT)
    await _step(auth, session["id"], 1)  # fails: no move
    assert await redis.exists(f"liveness:progress:{session['id']}") == 0

    _, passed = await _start(auth)
    assert (await _run(auth, passed["id"]))["status"] == "succeeded"
    assert await redis.exists(f"liveness:progress:{passed['id']}") == 0


# --- replay, reuse, forgery ------------------------------------------------------------------


async def test_a_decision_is_final_and_replays_identically(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    reader = _checking(auth, FaceReading(faces=0))
    _, session = await _start(auth)
    first = await _step(auth, session["id"], 0)
    # Even if the photo would now pass, the recorded failure stands.
    reader.readings.append(STRAIGHT)
    second = await _step(auth, session["id"], 0)
    assert first == second
    assert len(reader.read_photos) == 1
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
    _checking(auth)
    _, owners_session = await _start(auth)

    auth.client.cookies.clear()
    await auth.sign_in(_email())  # a different student
    status, body = await _step(auth, owners_session["id"], 0)
    assert (status, body["code"]) == (404, "liveness_session_not_found")


async def test_unknown_sessions_are_not_found(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    status, _ = await _step(auth, str(uuid.uuid4()), 0)
    assert status == 404


async def test_a_forged_client_result_changes_nothing(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _checking(auth, FaceReading(faces=0))
    _, session = await _start(auth)
    # The endpoint takes a photo, not a verdict: a body claiming one is refused.
    response = await auth.client.post(
        _step_url(session["id"]),
        json={"step": 0, "photo": _photo(0), "status": "succeeded", "humanVerified": True},
    )
    assert response.status_code == 422
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is False
    # The photo alone is judged on its own.
    _, decision = await _step(auth, session["id"], 0)
    assert (decision["status"], decision["reason"]) == ("failed", "no_face")


async def test_sessions_from_another_checker_are_not_decided(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _, session = await _start(auth)  # local_dev
    _checking(auth)  # the app now judges faces
    status, _ = await _step(auth, session["id"], 0)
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
    reader = _checking(auth)
    _, session = await _start(auth)
    redis = auth.app.state.rate_limiter.client
    key = f"liveness:judging:{session['id']}"
    await redis.set(key, "1", ex=60)  # another request is reading this check's photo
    status, body = await _step(auth, session["id"], 0)
    assert (status, body["code"]) == (409, "liveness_in_progress")
    assert reader.read_photos == []

    await redis.delete(key)
    assert (await _run(auth, session["id"]))["status"] == "succeeded"
    assert await redis.exists(key) == 0  # let go once decided
