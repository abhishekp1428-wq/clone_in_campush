"""Email one-time-code sign-in: issue, verify, resend, expiry, attempts, limits."""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.security import sha256_hex
from app.db.enums import AuthProvider, UserStatus
from app.db.models import AuditLog, AuthIdentity, OtpChallenge, User, UserSession
from tests.auth.conftest import AuthHarness, open_harness

pytestmark = pytest.mark.integration


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


def _wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


async def _challenge(auth: AuthHarness, challenge_id: str) -> OtpChallenge:
    auth.db.expire_all()
    row = await auth.db.get(OtpChallenge, uuid.UUID(challenge_id))
    assert row is not None
    return row


async def _verify(auth: AuthHarness, challenge_id: str, code: str) -> tuple[int, dict[str, object]]:
    response = await auth.client.post(
        "/v1/auth/email/verify", json={"challengeId": challenge_id, "code": code}
    )
    return response.status_code, response.json()


# --- issuing ---------------------------------------------------------------------


async def test_start_emails_a_six_digit_code(auth: AuthHarness) -> None:
    email = _email()
    body = await auth.start(email.upper())

    assert body["email"] == email  # normalised
    assert set(body) == {
        "challengeId",
        "email",
        "expiresAt",
        "resendAvailableAt",
        "expiresInSeconds",
        "resendAfterSeconds",
        # False here and for every student: true only for the one provisioned
        # account whose code is handed over instead of emailed.
        "codeSupplied",
    }
    assert body["codeSupplied"] is False
    expires = datetime.fromisoformat(body["expiresAt"])
    assert timedelta(minutes=9) < expires - datetime.now(UTC) <= timedelta(minutes=10)
    assert 595 <= body["expiresInSeconds"] <= 600
    assert 25 <= body["resendAfterSeconds"] <= 30
    [message] = auth.mail.sent
    code = auth.mail.last_code(email)
    assert message.to == email
    assert code in message.text
    assert code in message.html


async def test_codes_are_stored_only_as_keyed_hashes(auth: AuthHarness) -> None:
    email = _email()
    body = await auth.start(email)
    code = auth.mail.last_code(email)
    row = await _challenge(auth, body["challengeId"])
    assert code not in row.code_hash
    assert row.code_hash != sha256_hex(code)  # keyed, not a plain digest
    assert len(row.code_hash) == 64


@pytest.mark.parametrize("email", ["", "not-an-email", "a@b", "student@@example.edu"])
async def test_start_rejects_invalid_addresses(auth: AuthHarness, email: str) -> None:
    response = await auth.client.post("/v1/auth/email/start", json={"email": email})
    assert response.status_code == 422
    assert response.json()["code"] in {"invalid_email", "validation_failed"}
    assert auth.mail.sent == []


async def test_start_responds_the_same_for_new_and_existing_accounts(auth: AuthHarness) -> None:
    existing = _email()
    await auth.sign_in(existing)
    new = await auth.start(_email())
    again = await auth.start(existing)
    assert set(new) == set(again)


async def test_email_failure_is_a_retryable_error_and_leaves_nothing_behind(
    auth: AuthHarness,
) -> None:
    auth.mail.fail = True
    response = await auth.client.post("/v1/auth/email/start", json={"email": _email()})
    assert response.status_code == 503
    assert response.json()["code"] == "email_unavailable"
    count = await auth.db.scalar(select(func.count()).select_from(OtpChallenge))
    assert count == 0


# --- verifying ---------------------------------------------------------------------


async def test_correct_code_signs_in_and_creates_the_account(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    response = await auth.client.post(
        "/v1/auth/email/verify",
        json={"challengeId": challenge["challengeId"], "code": auth.mail.last_code(email)},
        headers={"User-Agent": "pytest-browser"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["isNewUser"] is True
    assert body["user"]["email"] == email
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("cc_session=")
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert "Path=/" in cookie
    assert "Max-Age=2592000" in cookie

    token = auth.client.cookies["cc_session"]
    user = await auth.db.scalar(select(User).where(User.email == email))
    assert user is not None
    assert user.status is UserStatus.ACTIVE
    assert user.last_login_at is not None
    session_row = await auth.db.scalar(select(UserSession).where(UserSession.user_id == user.id))
    assert session_row is not None
    assert session_row.token_hash == sha256_hex(token)  # only the hash is stored
    assert session_row.user_agent == "pytest-browser"
    identity = await auth.db.scalar(select(AuthIdentity).where(AuthIdentity.user_id == user.id))
    assert identity is not None
    assert identity.provider is AuthProvider.EMAIL_OTP
    audit = await auth.db.scalar(select(AuditLog).where(AuditLog.action == "auth.signed_in"))
    assert audit is not None
    # The college the address proved, or null when it proved none and the
    # student will send a photo of their ID instead.
    assert audit.details == {
        "method": "email_otp",
        "new_user": True,
        "college": "test-college",
    }
    assert (await _challenge(auth, challenge["challengeId"])).consumed_at is not None


async def test_returning_student_gets_the_same_account(auth: AuthHarness) -> None:
    email = _email()
    first = await auth.sign_in(email)
    auth.client.cookies.clear()
    second = await auth.sign_in(email)
    assert second["isNewUser"] is False
    assert second["user"]["id"] == first["user"]["id"]
    assert await auth.db.scalar(select(func.count()).select_from(User)) == 1


async def test_a_code_works_only_once(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    code = auth.mail.last_code(email)
    assert (await _verify(auth, challenge["challengeId"], code))[0] == 200
    status, body = await _verify(auth, challenge["challengeId"], code)
    assert status == 410
    assert body["code"] == "code_expired"


async def test_wrong_codes_count_down_then_lock_the_challenge(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    code = auth.mail.last_code(email)

    for left in (4, 3, 2, 1):
        status, body = await _verify(auth, challenge["challengeId"], _wrong(code))
        assert status == 422
        assert body["code"] == "code_invalid"
        assert body["detail"] == f"{left} attempt{'s' if left != 1 else ''} left."
    status, body = await _verify(auth, challenge["challengeId"], _wrong(code))
    assert status == 429
    assert body["code"] == "code_attempts_exhausted"

    # Even the right code is refused once the challenge is locked.
    status, body = await _verify(auth, challenge["challengeId"], code)
    assert status == 429
    assert body["code"] == "code_attempts_exhausted"
    assert (await _challenge(auth, challenge["challengeId"])).attempts == 5


async def test_expired_codes_are_refused(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    await auth.db.execute(
        update(OtpChallenge)
        .where(OtpChallenge.id == uuid.UUID(challenge["challengeId"]))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    status, body = await _verify(auth, challenge["challengeId"], auth.mail.last_code(email))
    assert status == 410
    assert body["code"] == "code_expired"


async def test_a_new_code_request_invalidates_the_previous_code(auth: AuthHarness) -> None:
    email = _email()
    first = await auth.start(email)
    first_code = auth.mail.last_code(email)
    second = await auth.start(email)
    status, _ = await _verify(auth, first["challengeId"], first_code)
    assert status == 410
    status, _ = await _verify(auth, second["challengeId"], auth.mail.last_code(email))
    assert status == 200


async def test_unknown_challenge_is_refused(auth: AuthHarness) -> None:
    status, body = await _verify(auth, str(uuid.uuid4()), "123456")
    assert status == 410
    assert body["code"] == "code_expired"


@pytest.mark.parametrize("code", ["12345", "1234567", "12a456", " 12345", ""])
async def test_malformed_codes_fail_validation(auth: AuthHarness, code: str) -> None:
    challenge = await auth.start(_email())
    status, body = await _verify(auth, challenge["challengeId"], code)
    assert status == 422
    assert body["code"] == "validation_failed"


async def test_suspended_accounts_cannot_sign_in(auth: AuthHarness) -> None:
    email = _email()
    await auth.sign_in(email)
    await auth.db.execute(update(User).values(status=UserStatus.SUSPENDED))
    await auth.db.commit()
    auth.client.cookies.clear()
    challenge = await auth.start(email)
    status, body = await _verify(auth, challenge["challengeId"], auth.mail.last_code(email))
    assert status == 403
    assert body["code"] == "account_suspended"
    assert "cc_session" not in auth.client.cookies


# --- resending ---------------------------------------------------------------------


async def _allow_resend_now(auth: AuthHarness, challenge_id: str) -> None:
    await auth.db.execute(
        update(OtpChallenge)
        .where(OtpChallenge.id == uuid.UUID(challenge_id))
        .values(last_sent_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await auth.db.commit()


async def test_resend_has_a_cooldown(auth: AuthHarness) -> None:
    challenge = await auth.start(_email())
    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 429
    assert response.json()["code"] == "resend_too_soon"
    assert 1 <= int(response.headers["retry-after"]) <= 31


async def test_resend_sends_a_fresh_code_and_retires_the_old_one(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    old_code = auth.mail.last_code(email)
    await _allow_resend_now(auth, challenge["challengeId"])

    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 200
    assert response.json()["challengeId"] == challenge["challengeId"]
    assert len(auth.mail.sent) == 2
    new_code = auth.mail.last_code(email)
    if new_code != old_code:  # 1-in-a-million collision would make this check meaningless
        status, _ = await _verify(auth, challenge["challengeId"], old_code)
        assert status == 422
    status, _ = await _verify(auth, challenge["challengeId"], new_code)
    assert status == 200


async def test_resend_does_not_reset_wrong_attempts(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    for _ in range(4):
        await _verify(auth, challenge["challengeId"], _wrong(auth.mail.last_code(email)))
    await _allow_resend_now(auth, challenge["challengeId"])
    await auth.client.post("/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]})
    status, body = await _verify(auth, challenge["challengeId"], _wrong(auth.mail.last_code(email)))
    assert status == 429
    assert body["code"] == "code_attempts_exhausted"


async def test_resend_stops_after_the_maximum(auth: AuthHarness) -> None:
    challenge = await auth.start(_email())
    for _ in range(4):  # sends 2..5
        await _allow_resend_now(auth, challenge["challengeId"])
        response = await auth.client.post(
            "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
        )
        assert response.status_code == 200
    await _allow_resend_now(auth, challenge["challengeId"])
    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 429
    assert response.json()["code"] == "resend_limit_reached"


async def test_resend_replaces_an_expired_code(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    await auth.db.execute(
        update(OtpChallenge)
        .where(OtpChallenge.id == uuid.UUID(challenge["challengeId"]))
        .values(
            expires_at=datetime.now(UTC) - timedelta(seconds=1),
            last_sent_at=datetime.now(UTC) - timedelta(minutes=11),
        )
    )
    await auth.db.commit()

    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 200
    assert response.json()["expiresInSeconds"] >= 595
    status, _ = await _verify(auth, challenge["challengeId"], auth.mail.last_code(email))
    assert status == 200


async def test_a_locked_challenge_cannot_be_resent(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    for _ in range(5):
        await _verify(auth, challenge["challengeId"], _wrong(auth.mail.last_code(email)))
    await _allow_resend_now(auth, challenge["challengeId"])
    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 429
    assert response.json()["code"] == "code_attempts_exhausted"
    assert len(auth.mail.sent) == 1
    # Starting over issues a fresh challenge with a fresh attempt budget.
    fresh = await auth.start(email)
    status, _ = await _verify(auth, fresh["challengeId"], auth.mail.last_code(email))
    assert status == 200


async def test_resend_of_a_used_challenge_is_refused(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    await _verify(auth, challenge["challengeId"], auth.mail.last_code(email))
    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code == 410


# --- rate limits -------------------------------------------------------------------


@pytest.fixture
async def strict_auth(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(
        db_engine, auth_otp_email_limit=2, auth_otp_ip_limit=3, auth_verify_ip_limit=3
    ):
        yield harness


async def test_code_requests_are_limited_per_email(strict_auth: AuthHarness) -> None:
    email = _email()
    await strict_auth.start(email)
    await strict_auth.start(email.upper())  # same address after normalisation
    response = await strict_auth.client.post("/v1/auth/email/start", json={"email": email})
    assert response.status_code == 429
    assert response.json()["code"] == "rate_limited"
    assert 1 <= int(response.headers["retry-after"]) <= 900
    assert len(strict_auth.mail.sent) == 2


async def test_code_requests_are_limited_per_ip(strict_auth: AuthHarness) -> None:
    for _ in range(3):
        await strict_auth.start(_email())
    response = await strict_auth.client.post("/v1/auth/email/start", json={"email": _email()})
    assert response.status_code == 429


async def test_verification_attempts_are_limited_per_ip(strict_auth: AuthHarness) -> None:
    challenge = await strict_auth.start(_email())
    for _ in range(3):
        status, _ = await _verify(strict_auth, challenge["challengeId"], "000000")
        assert status in {422, 200}
    status, body = await _verify(strict_auth, challenge["challengeId"], "000000")
    assert status == 429
    assert body["code"] == "rate_limited"


# --- logging -----------------------------------------------------------------------


async def test_codes_and_tokens_never_reach_the_logs(
    db_engine: AsyncEngine, capsys: pytest.CaptureFixture[str]
) -> None:
    async for harness in open_harness(db_engine, log_level="DEBUG"):
        email = _email()
        challenge = await harness.start(email)
        code = harness.mail.last_code(email)
        await _verify(harness, challenge["challengeId"], _wrong(code))
        await _verify(harness, challenge["challengeId"], code)
        token = harness.client.cookies["cc_session"]
        await harness.client.get("/v1/me")
        output = capsys.readouterr().out
        assert "otp_sent" in output  # the events are logged...
        for value in (
            code,
            _wrong(code),
        ):  # ...without the codes (timestamps' microseconds excluded)
            assert not re.search(rf"(?<![\d.]){value}(?!\d)", output)
        assert token not in output
        assert email not in output


# --- the optional number offered when joining -------------------------------------


async def test_a_number_offered_when_joining_is_kept_encrypted(auth: AuthHarness) -> None:
    """Offered on the join screen so a student can be reached about their ID
    check. It is never a way in, and never readable from a database dump."""
    email = _email()
    challenge = await auth.start(email)
    response = await auth.client.post(
        "/v1/auth/email/verify",
        json={
            "challengeId": challenge["challengeId"],
            "code": auth.mail.last_code(email),
            "phone": "+919876543210",
        },
    )
    assert response.status_code == 200, response.text

    auth.db.expire_all()
    user = await auth.db.scalar(select(User).where(User.email == email))
    assert user is not None
    assert user.phone is not None
    assert b"9876543210" not in user.phone  # sealed, not stored as typed
    cipher = auth.app.state.field_cipher
    assert cipher.decrypt(user.phone, purpose="user-phone", owner=str(user.id)) == "+919876543210"
    # And it is not handed back out with the session.
    assert "phone" not in response.json()["user"]


async def test_a_number_that_is_not_one_is_refused(auth: AuthHarness) -> None:
    email = _email()
    challenge = await auth.start(email)
    response = await auth.client.post(
        "/v1/auth/email/verify",
        json={
            "challengeId": challenge["challengeId"],
            "code": auth.mail.last_code(email),
            "phone": "not a phone",
        },
    )
    assert response.status_code == 422


async def test_signing_in_again_never_replaces_the_number(auth: AuthHarness) -> None:
    """A second sign-in must not quietly overwrite what a student gave once."""
    email = _email()
    challenge = await auth.start(email)
    await auth.client.post(
        "/v1/auth/email/verify",
        json={
            "challengeId": challenge["challengeId"],
            "code": auth.mail.last_code(email),
            "phone": "+919876543210",
        },
    )
    second = await auth.start(email)
    await auth.client.post(
        "/v1/auth/email/verify",
        json={
            "challengeId": second["challengeId"],
            "code": auth.mail.last_code(email),
            "phone": "+910000000000",
        },
    )

    auth.db.expire_all()
    user = await auth.db.scalar(select(User).where(User.email == email))
    assert user is not None
    assert user.phone is not None
    cipher = auth.app.state.field_cipher
    assert cipher.decrypt(user.phone, purpose="user-phone", owner=str(user.id)) == "+919876543210"
