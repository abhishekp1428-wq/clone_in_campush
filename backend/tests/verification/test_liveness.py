"""Liveness: who can start a check, how the server decides, and what can't be forged."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import AuditLog, LivenessSession, User
from app.modules.auth.sessions import create_session
from app.modules.verification.providers import LivenessProviderError, ProviderStatus
from tests.auth.conftest import AuthHarness, open_harness
from tests.db.factories import make_user
from tests.verification.conftest import ScriptedProvider, result

pytestmark = pytest.mark.integration

START = "/v1/verification/liveness/sessions"


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


def _result_url(session_id: str) -> str:
    return f"{START}/{session_id}/result"


async def _start(auth: AuthHarness) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post(START)
    return response.status_code, response.json()


async def _decide(auth: AuthHarness, session_id: str) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post(_result_url(session_id))
    return response.status_code, response.json()


def _scripted(auth: AuthHarness, *outcomes: Any) -> ScriptedProvider:
    provider = ScriptedProvider(results=list(outcomes))
    auth.app.state.liveness_provider = provider
    return provider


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


# --- the local development provider, end to end ----------------------------------------


async def test_local_check_verifies_the_student(auth: AuthHarness) -> None:
    signed_in = await auth.sign_in(_email())
    assert signed_in["user"]["humanVerified"] is False

    status, session = await _start(auth)
    assert status == 201
    assert session["provider"] == "local_dev"
    assert session["credentials"] is None
    assert 170 <= session["expiresInSeconds"] <= 180

    status, decision = await _decide(auth, session["id"])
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
    await _decide(auth, session["id"])
    status, body = await _start(auth)
    assert (status, body["code"]) == (409, "already_human_verified")


# --- deciding (scripted provider) -----------------------------------------------------------


async def test_confidence_below_the_threshold_fails_then_a_retry_can_pass(
    auth: AuthHarness,
) -> None:
    await auth.sign_in(_email())
    _scripted(
        auth,
        result(ProviderStatus.SUCCEEDED, 42.5),
        result(ProviderStatus.SUCCEEDED, 97.25),
    )

    _, first = await _start(auth)
    status, decision = await _decide(auth, first["id"])
    assert status == 200
    assert decision == {"status": "failed", "reason": "low_confidence", "humanVerified": False}

    _, second = await _start(auth)
    _, decision = await _decide(auth, second["id"])
    assert decision["humanVerified"] is True
    stored = await auth.db.scalar(
        select(LivenessSession).where(LivenessSession.id == uuid.UUID(second["id"]))
    )
    assert stored is not None
    assert float(stored.confidence or 0) == 97.25


@pytest.mark.parametrize(
    ("provider_status", "expected"),
    [
        (ProviderStatus.FAILED, ("failed", "provider_failed")),
        (ProviderStatus.EXPIRED, ("expired", "expired")),
    ],
)
async def test_provider_failures_and_expiry(
    auth: AuthHarness, provider_status: ProviderStatus, expected: tuple[str, str]
) -> None:
    await auth.sign_in(_email())
    _scripted(auth, result(provider_status))
    _, session = await _start(auth)
    _, decision = await _decide(auth, session["id"])
    assert (decision["status"], decision["reason"]) == expected
    assert decision["humanVerified"] is False


async def test_an_unfinished_check_asks_the_client_to_retry(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _scripted(auth, result(ProviderStatus.IN_PROGRESS), result(ProviderStatus.SUCCEEDED, 99.0))
    _, session = await _start(auth)

    response = await auth.client.post(_result_url(session["id"]))
    assert response.status_code == 409
    assert response.json()["code"] == "liveness_in_progress"
    assert response.headers["retry-after"] == "1"

    _, decision = await _decide(auth, session["id"])
    assert decision["status"] == "succeeded"


async def test_an_abandoned_check_expires(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _scripted(auth, result(ProviderStatus.CREATED))
    _, session = await _start(auth)
    await auth.db.execute(
        update(LivenessSession).values(expires_at=datetime.now(UTC) - timedelta(minutes=20))
    )
    await auth.db.commit()
    _, decision = await _decide(auth, session["id"])
    assert (decision["status"], decision["reason"]) == ("expired", "abandoned")


# --- replay, reuse, forgery ------------------------------------------------------------------


async def test_a_decision_is_final_and_replays_identically(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    provider = _scripted(auth, result(ProviderStatus.SUCCEEDED, 12.0))
    _, session = await _start(auth)
    first = await _decide(auth, session["id"])
    # Even if the provider would now say "succeeded", the recorded failure stands.
    provider.results.append(result(ProviderStatus.SUCCEEDED, 99.0))
    second = await _decide(auth, session["id"])
    assert first == second
    assert len(provider.asked) == 1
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
    _scripted(auth, result(ProviderStatus.SUCCEEDED, 99.0))
    _, owners_session = await _start(auth)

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
    _scripted(auth, result(ProviderStatus.FAILED))
    _, session = await _start(auth)
    # The endpoint takes no result from the client: it asks the provider itself.
    response = await auth.client.post(
        _result_url(session["id"]), json={"status": "succeeded", "confidence": 100}
    )
    assert response.json()["status"] == "failed"
    assert (await auth.client.get("/v1/me")).json()["humanVerified"] is False


# --- provider outages and limits ----------------------------------------------------------------


async def test_provider_outage_on_start_is_retryable_and_leaves_nothing(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    provider = _scripted(auth)
    provider.fail_create = True
    status, body = await _start(auth)
    assert (status, body["code"]) == (503, "liveness_unavailable")
    assert await auth.db.scalar(select(func.count()).select_from(LivenessSession)) == 0


async def test_provider_outage_on_result_keeps_the_session_open(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _scripted(auth, LivenessProviderError(), result(ProviderStatus.SUCCEEDED, 99.0))
    _, session = await _start(auth)
    status, body = await _decide(auth, session["id"])
    assert (status, body["code"]) == (503, "liveness_unavailable")
    _, decision = await _decide(auth, session["id"])
    assert decision["status"] == "succeeded"


async def test_sessions_from_another_provider_are_not_decided(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    _, session = await _start(auth)  # local_dev
    _scripted(auth, result(ProviderStatus.SUCCEEDED, 99.0))  # the app now uses Rekognition
    status, _ = await _decide(auth, session["id"])
    assert status == 404


@pytest.fixture
async def limited(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine, liveness_attempt_limit=2):
        yield harness


async def test_starts_are_rate_limited_per_student(limited: AuthHarness) -> None:
    await limited.sign_in(_email())
    _scripted(limited, result(ProviderStatus.FAILED), result(ProviderStatus.FAILED))
    for _ in range(2):
        status, _ = await _start(limited)
        assert status == 201
    status, body = await _start(limited)
    assert (status, body["code"]) == (429, "rate_limited")
