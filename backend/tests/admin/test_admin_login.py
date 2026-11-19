"""Admin sign-in: the second factor, and what it refuses.

The console behind this login can suspend a student, read held private content
and grant a paid plan, so the code has to come from the account's enrolled
authenticator and nowhere else. Accepting any six digits made knowing an
operator's address enough to take the whole console.
"""

from __future__ import annotations

import time
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.enums import AdminRole
from app.db.models.admin import AdminUser
from app.modules.admin import totp
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)

pytestmark = pytest.mark.integration

ADMIN_EMAIL = "ops@campuscrush.test"


async def _enrolled(db: AsyncSession, role: AdminRole = AdminRole.MODERATOR) -> str:
    """An active admin account, returning its base32 TOTP secret."""
    secret = totp.generate_secret()
    db.add(AdminUser(email=ADMIN_EMAIL, role=role, totp_secret=secret))
    await db.commit()
    return secret


async def _login(harness: AuthHarness, code: str, email: str = ADMIN_EMAIL) -> Any:
    return await harness.client.post("/v1/admin/auth/login", json={"email": email, "code": code})


def _live(secret: str) -> str:
    return totp.code_at(secret, totp.current_step(time.time()))


def _wrong(secret: str) -> str:
    """Six digits that are not any code the server accepts right now."""
    now = totp.current_step(time.time())
    valid = {totp.code_at(secret, step) for step in range(now - 1, now + 2)}
    return next(code for code in ("000000", "111111", "222222", "333333") if code not in valid)


# --- the second factor -------------------------------------------------------------------------


async def test_the_enrolled_code_signs_the_operator_in(auth: AuthHarness) -> None:  # noqa: F811
    secret = await _enrolled(auth.db)
    response = await _login(auth, totp.code_at(secret, totp.current_step(time.time())))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["email"] == ADMIN_EMAIL
    assert body["role"] == "moderator"
    # The session travels as the HttpOnly cookie only, never in a body a script can read.
    assert "token" not in body
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("cc_admin_session=")
    assert "HttpOnly" in cookie

    whoami = await auth.client.get("/v1/admin/me")
    assert whoami.status_code == 200
    assert whoami.json()["email"] == ADMIN_EMAIL


@pytest.mark.parametrize("code", ["000000", "123456", "999999"])
async def test_a_guessed_six_digit_code_is_refused(auth: AuthHarness, code: str) -> None:  # noqa: F811
    """Any six digits used to be accepted outright."""
    secret = await _enrolled(auth.db)
    # Skip the (vanishingly unlikely) case where the guess is the real code.
    valid = {
        totp.code_at(secret, step)
        for step in range(totp.current_step(time.time()) - 1, totp.current_step(time.time()) + 2)
    }
    if code in valid:
        pytest.skip("the guessed code happens to be the live one")

    response = await _login(auth, code)
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_admin_credentials"


async def test_a_code_from_another_secret_is_refused(auth: AuthHarness) -> None:  # noqa: F811
    await _enrolled(auth.db)
    someone_elses = totp.generate_secret()
    response = await _login(auth, totp.code_at(someone_elses, totp.current_step(time.time())))
    assert response.status_code == 401


async def test_an_expired_code_is_refused(auth: AuthHarness) -> None:  # noqa: F811
    """A code from well outside the tolerance window no longer works."""
    secret = await _enrolled(auth.db)
    stale_step = totp.current_step(time.time()) - 10
    response = await _login(auth, totp.code_at(secret, stale_step))
    assert response.status_code == 401


async def test_a_code_cannot_be_used_twice(auth: AuthHarness) -> None:  # noqa: F811
    """Watching an operator type a code must not leave it usable."""
    secret = await _enrolled(auth.db)
    code = totp.code_at(secret, totp.current_step(time.time()))

    assert (await _login(auth, code)).status_code == 200
    replayed = await _login(auth, code)
    assert replayed.status_code == 401
    assert replayed.json()["code"] == "invalid_admin_credentials"


async def test_an_unknown_or_revoked_account_cannot_sign_in(auth: AuthHarness) -> None:  # noqa: F811
    secret = await _enrolled(auth.db)
    stranger = await auth.client.post(
        "/v1/admin/auth/login",
        json={"email": "nobody@campuscrush.test", "code": "123456"},
    )
    assert stranger.status_code == 401
    assert stranger.json()["code"] == "invalid_admin_credentials"

    admin = await auth.db.scalar(select(AdminUser).where(AdminUser.email == ADMIN_EMAIL))
    assert admin is not None
    admin.is_active = False
    await auth.db.commit()

    revoked = await _login(auth, totp.code_at(secret, totp.current_step(time.time())))
    assert revoked.status_code == 401
    assert revoked.json()["code"] == "invalid_admin_credentials"


# --- the boundary with students ----------------------------------------------------------------


async def test_a_student_session_is_not_an_admin_session(auth: AuthHarness) -> None:  # noqa: F811
    """The console is reached with its own credential, never a student's."""
    await _enrolled(auth.db)
    await auth.sign_in("student@example.edu")

    for path in ("/v1/admin/me", "/v1/admin/cases", "/v1/admin/audit-logs"):
        response = await auth.client.get(path)
        assert response.status_code == 401, f"{path} answered {response.status_code}"


async def test_the_console_needs_a_credential(auth: AuthHarness) -> None:  # noqa: F811
    response = await auth.client.get("/v1/admin/cases")
    assert response.status_code == 401
    assert response.json()["code"] == "admin_authentication_required"


async def test_a_made_up_session_cookie_is_refused(auth: AuthHarness) -> None:  # noqa: F811
    auth.client.cookies.set("cc_admin_session", "0" * 64)
    response = await auth.client.get("/v1/admin/cases")
    assert response.status_code == 401
    assert response.json()["code"] == "admin_session_invalid"


async def test_a_bearer_token_is_not_a_credential(auth: AuthHarness) -> None:  # noqa: F811
    """Caddy strips Authorization after its gate, so a Bearer token could only
    ever be a second way in, never a way the console works."""
    secret = await _enrolled(auth.db)
    assert (await _login(auth, _live(secret))).status_code == 200
    token = auth.client.cookies["cc_admin_session"]
    auth.client.cookies.clear()

    response = await auth.client.get("/v1/admin/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401


# --- least privilege ---------------------------------------------------------------------------


async def test_support_cannot_act_on_a_moderation_case(auth: AuthHarness) -> None:  # noqa: F811
    """`support` may read summaries but not execute moderation (Decision D11)."""
    secret = await _enrolled(auth.db, AdminRole.SUPPORT)
    signed_in = await _login(auth, totp.code_at(secret, totp.current_step(time.time())))
    assert signed_in.status_code == 200

    acted = await auth.client.post(
        f"/v1/admin/cases/{'0' * 8}-0000-0000-0000-{'0' * 12}/action",
        json={"action": "warn", "reason": "testing the role boundary"},
    )
    assert acted.status_code == 403
    assert acted.json()["code"] == "insufficient_permissions"


# --- guessing ----------------------------------------------------------------------------------


async def test_a_wrong_code_and_an_unknown_address_get_the_same_answer(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """A different answer for a wrong code would tell a guesser who the operators are."""
    secret = await _enrolled(auth.db)
    wrong_code = await _login(auth, _wrong(secret))
    unknown = await _login(auth, "123456", email="nobody@campuscrush.test")

    assert wrong_code.status_code == unknown.status_code == 401
    assert wrong_code.json()["code"] == unknown.json()["code"] == "invalid_admin_credentials"
    assert wrong_code.json()["title"] == unknown.json()["title"]


async def test_five_wrong_codes_lock_the_address_even_against_the_right_one(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """Without a limit, a guesser who knows the address gets in within hours."""
    secret = await _enrolled(auth.db)
    for _ in range(5):
        assert (await _login(auth, _wrong(secret))).status_code == 401

    locked = await _login(auth, _live(secret))
    assert locked.status_code == 429
    assert locked.json()["code"] == "admin_sign_in_locked"
    assert 0 < int(locked.headers["retry-after"]) <= 15 * 60


async def test_a_mistake_or_two_does_not_lock_anyone_out(auth: AuthHarness) -> None:  # noqa: F811
    secret = await _enrolled(auth.db)
    for _ in range(4):
        assert (await _login(auth, _wrong(secret))).status_code == 401

    assert (await _login(auth, _live(secret))).status_code == 200


async def test_an_unknown_address_locks_like_a_real_one(auth: AuthHarness) -> None:  # noqa: F811
    """Otherwise the lock itself would show which addresses are operators."""
    for _ in range(5):
        response = await _login(auth, "123456", email="nobody@campuscrush.test")
        assert response.status_code == 401

    response = await _login(auth, "123456", email="nobody@campuscrush.test")
    assert response.status_code == 429
    assert response.json()["code"] == "admin_sign_in_locked"


async def test_one_network_cannot_work_through_a_list_of_addresses(
    auth: AuthHarness,  # noqa: F811
) -> None:
    secret = await _enrolled(auth.db)
    for n in range(20):
        response = await _login(auth, "123456", email=f"guess{n}@campuscrush.test")
        assert response.status_code == 401

    # A fresh address, and the right code for it: the network has used its tries.
    locked = await _login(auth, _live(secret))
    assert locked.status_code == 429
    assert locked.json()["code"] == "admin_sign_in_locked"
