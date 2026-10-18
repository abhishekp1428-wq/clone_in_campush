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


async def _login(harness: AuthHarness, code: str) -> Any:
    return await harness.client.post(
        "/v1/admin/auth/login", json={"email": ADMIN_EMAIL, "code": code}
    )


# --- the second factor -------------------------------------------------------------------------


async def test_the_enrolled_code_signs_the_operator_in(auth: AuthHarness) -> None:  # noqa: F811
    secret = await _enrolled(auth.db)
    response = await _login(auth, totp.code_at(secret, totp.current_step(time.time())))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["email"] == ADMIN_EMAIL
    assert body["role"] == "moderator"
    assert body["token"]

    whoami = await auth.client.get(
        "/v1/admin/me", headers={"Authorization": f"Bearer {body['token']}"}
    )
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
    assert response.json()["code"] == "invalid_admin_code"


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
    assert replayed.json()["code"] == "invalid_admin_code"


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


async def test_a_made_up_bearer_token_is_refused(auth: AuthHarness) -> None:  # noqa: F811
    response = await auth.client.get(
        "/v1/admin/cases", headers={"Authorization": "Bearer " + "0" * 64}
    )
    assert response.status_code == 401


# --- least privilege ---------------------------------------------------------------------------


async def test_support_cannot_act_on_a_moderation_case(auth: AuthHarness) -> None:  # noqa: F811
    """`support` may read summaries but not execute moderation (Decision D11)."""
    secret = await _enrolled(auth.db, AdminRole.SUPPORT)
    token = (await _login(auth, totp.code_at(secret, totp.current_step(time.time())))).json()[
        "token"
    ]
    headers = {"Authorization": f"Bearer {token}"}

    acted = await auth.client.post(
        f"/v1/admin/cases/{'0' * 8}-0000-0000-0000-{'0' * 12}/action",
        json={"action": "warn", "reason": "testing the role boundary"},
        headers=headers,
    )
    assert acted.status_code == 403
    assert acted.json()["code"] == "insufficient_permissions"
