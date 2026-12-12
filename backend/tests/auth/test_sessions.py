"""Server-side sessions: restore, expiry, sliding refresh, revocation, logout."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Response
from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.security import sha256_hex
from app.db.enums import UserStatus
from app.db.models import AuditLog, User, UserSession
from app.modules.auth.sessions import clear_session_cookie, set_session_cookie
from tests.auth.conftest import AuthHarness, open_harness
from tests.conftest import deployed_overrides, make_settings

pytestmark = pytest.mark.integration


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


async def _session_row(auth: AuthHarness) -> UserSession:
    auth.db.expire_all()
    token = auth.client.cookies["cc_session"]
    row = await auth.db.scalar(
        select(UserSession).where(UserSession.token_hash == sha256_hex(token))
    )
    assert row is not None
    return row


async def test_protected_endpoints_require_a_session(auth: AuthHarness) -> None:
    response = await auth.client.get("/v1/me")
    assert response.status_code == 401
    assert response.json()["code"] == "unauthenticated"
    assert response.headers["content-type"] == "application/problem+json"


async def test_an_unknown_cookie_reads_as_an_ended_session(auth: AuthHarness) -> None:
    auth.client.cookies.set("cc_session", "forged-token-value")
    response = await auth.client.get("/v1/me")
    assert response.status_code == 401
    assert response.json()["code"] == "session_expired"


async def test_session_endpoint_reports_signed_out_without_error(auth: AuthHarness) -> None:
    response = await auth.client.get("/v1/auth/session")
    assert response.status_code == 200
    assert response.json() == {"authenticated": False, "user": None}


async def test_the_cookie_restores_the_session(auth: AuthHarness) -> None:
    email = _email()
    signed_in = await auth.sign_in(email)

    me = await auth.client.get("/v1/me")
    assert me.status_code == 200
    assert me.json() == signed_in["user"]
    session = await auth.client.get("/v1/auth/session")
    assert session.json() == {"authenticated": True, "user": signed_in["user"]}
    assert "set-cookie" not in me.headers  # no refresh needed for a fresh session


async def test_expired_sessions_are_refused(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    row = await _session_row(auth)
    await auth.db.execute(
        update(UserSession)
        .where(UserSession.id == row.id)
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()

    response = await auth.client.get("/v1/me")
    assert response.status_code == 401
    assert response.json()["code"] == "session_expired"
    assert (await auth.client.get("/v1/auth/session")).json()["authenticated"] is False


async def test_activity_slides_the_expiry_forward(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    row = await _session_row(auth)
    two_days_ago = datetime.now(UTC) - timedelta(days=2)
    await auth.db.execute(
        update(UserSession)
        .where(UserSession.id == row.id)
        .values(last_seen_at=two_days_ago, expires_at=two_days_ago + timedelta(days=30))
    )
    await auth.db.commit()

    response = await auth.client.get("/v1/me")
    assert response.status_code == 200
    assert "Max-Age=2592000" in response.headers["set-cookie"]  # cookie lifetime renewed
    refreshed = await _session_row(auth)
    assert refreshed.expires_at > datetime.now(UTC) + timedelta(days=29)
    assert refreshed.last_seen_at > two_days_ago


async def test_a_burst_of_first_requests_of_the_day_does_not_lock_up_the_pool(
    db_engine: AsyncEngine,
) -> None:
    """Sliding a session's expiry needs a connection of its own. A request that
    asked for it while holding another locked the pool up as soon as as many
    asked at once as there are connections, until they all timed out."""
    async for auth in open_harness(
        db_engine,
        database_pool_size=2,
        database_max_overflow=0,
        database_pool_timeout_seconds=3,
    ):
        tokens = []
        for _ in range(4):
            await auth.sign_in(_email())
            tokens.append(auth.client.cookies["cc_session"])
            auth.client.cookies.clear()
        two_days_ago = datetime.now(UTC) - timedelta(days=2)
        await auth.db.execute(update(UserSession).values(last_seen_at=two_days_ago))
        await auth.db.commit()

        responses = await asyncio.gather(
            *(
                auth.client.get("/v1/me", headers={"Cookie": f"cc_session={token}"})
                for token in tokens
            )
        )
        assert [response.status_code for response in responses] == [200] * 4
        assert all("Max-Age=2592000" in response.headers["set-cookie"] for response in responses)
        seen = (await auth.db.scalars(select(UserSession.last_seen_at))).all()
        assert len(seen) == 4
        assert min(seen) > two_days_ago


async def test_logout_revokes_the_session_and_clears_the_cookie(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    token = auth.client.cookies["cc_session"]
    session_id = (await _session_row(auth)).id

    response = await auth.client.post("/v1/auth/logout")
    assert response.status_code == 204
    cleared = response.headers["set-cookie"]
    assert cleared.startswith('cc_session=""') or cleared.startswith("cc_session=;")
    assert "Max-Age=0" in cleared

    auth.db.expire_all()
    revoked = await auth.db.get(UserSession, session_id)
    assert revoked is not None
    assert revoked.revoked_at is not None
    assert await auth.db.scalar(select(AuditLog).where(AuditLog.action == "auth.signed_out"))

    # Replaying the old cookie (e.g. a copy taken before logout) no longer works.
    auth.client.cookies.set("cc_session", token)
    assert (await auth.client.get("/v1/me")).status_code == 401


async def test_logout_without_a_session_still_succeeds(auth: AuthHarness) -> None:
    response = await auth.client.post("/v1/auth/logout")
    assert response.status_code == 204


async def test_logout_ends_only_this_browser(auth: AuthHarness) -> None:
    email = _email()
    await auth.sign_in(email)
    laptop = auth.client.cookies["cc_session"]
    auth.client.cookies.clear()
    await auth.sign_in(email)
    await auth.client.post("/v1/auth/logout")
    auth.client.cookies.set("cc_session", laptop)
    assert (await auth.client.get("/v1/me")).status_code == 200


async def test_suspending_an_account_ends_its_sessions(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    await auth.db.execute(update(User).values(status=UserStatus.SUSPENDED))
    await auth.db.commit()
    assert (await auth.client.get("/v1/me")).status_code == 401


def test_cookie_is_secure_when_deployed() -> None:
    response = Response()
    set_session_cookie(response, "t", make_settings(**deployed_overrides()))
    cookie = response.headers["set-cookie"]
    assert "Secure" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie


def test_cookie_is_lax_unless_a_deployment_asks_for_none() -> None:
    """SameSite=lax is the default, and the first defence against CSRF: the
    browser won't send the session on a cross-site request at all. A deployment
    that also serves the native shell sets "none", which browsers honour only on
    a Secure cookie — so that combination is refused outside local."""
    response = Response()
    set_session_cookie(
        response, "t", make_settings(**deployed_overrides(), session_cookie_samesite="none")
    )
    cookie = response.headers["set-cookie"]
    assert "SameSite=none" in cookie
    assert "Secure" in cookie

    # Anywhere but localhost, "none" without Secure is a cookie the browser
    # throws away, so the settings refuse it rather than lose every session.
    with pytest.raises(ValidationError, match="needs a secure cookie"):
        make_settings(
            **deployed_overrides(env="staging"),
            session_cookie_samesite="none",
            session_cookie_secure=False,
        )


def test_cookie_attributes_match_when_cleared() -> None:
    settings = make_settings(**deployed_overrides(), session_cookie_domain="app.example.com")
    response = Response()
    clear_session_cookie(response, settings)
    cookie = response.headers["set-cookie"]
    assert "Domain=app.example.com" in cookie
    assert "Secure" in cookie
    assert "Max-Age=0" in cookie


def test_cookie_is_not_secure_on_local_http() -> None:
    response = Response()
    set_session_cookie(response, "t", make_settings(app_env="local"))
    assert "Secure" not in response.headers["set-cookie"]


async def test_signing_in_over_another_account_ends_that_session(auth: AuthHarness) -> None:
    """The new cookie overwrote the old one, but the old row stayed live, so a
    copy of the old cookie kept that account signed in."""
    await auth.sign_in(_email())
    first = auth.client.cookies["cc_session"]
    await auth.sign_in(_email())  # someone else, on the same browser

    auth.client.cookies.set("cc_session", first)
    assert (await auth.client.get("/v1/me")).status_code == 401


async def test_a_busy_session_still_ends_at_its_absolute_limit(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    row = await _session_row(auth)
    now = datetime.now(UTC)
    await auth.db.execute(
        update(UserSession)
        .where(UserSession.id == row.id)
        .values(
            created_at=now - timedelta(days=91),
            last_seen_at=now,
            expires_at=now + timedelta(days=29),
        )
    )
    await auth.db.commit()
    assert (await auth.client.get("/v1/me")).status_code == 401


async def test_sliding_never_passes_the_absolute_limit(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    row = await _session_row(auth)
    now = datetime.now(UTC)
    started = now - timedelta(days=89)
    await auth.db.execute(
        update(UserSession)
        .where(UserSession.id == row.id)
        .values(
            created_at=started,
            last_seen_at=now - timedelta(days=2),
            expires_at=now + timedelta(days=1),
        )
    )
    await auth.db.commit()

    assert (await auth.client.get("/v1/me")).status_code == 200
    refreshed = await _session_row(auth)
    assert refreshed.expires_at <= started + timedelta(days=90)


async def test_logout_that_cannot_reach_the_database_says_so(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Clearing the cookie anyway looked like a sign-out while the session
    stayed valid for anyone holding a copy."""
    from sqlalchemy.exc import OperationalError

    from app.modules.auth import router

    await auth.sign_in(_email())

    async def unreachable(*_args: object) -> None:
        raise OperationalError("UPDATE user_sessions", {}, Exception("connection refused"))

    monkeypatch.setattr(router, "revoke_session", unreachable)
    response = await auth.client.post("/v1/auth/logout")
    assert response.status_code == 503
    assert response.json()["code"] == "sign_out_failed"
    assert "set-cookie" not in response.headers
