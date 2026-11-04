"""The demo sign-in, and why it must not exist on staging or production.

``/v1/auth/demo-login`` mints a session for whatever address it is handed, and
marks the account college-verified and human-verified on request. That is the
whole of Phases 4, 5 and 6 bypassed, so the route is gated on the environment
rather than on anything the caller sends. These tests hold that gate shut.
"""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from tests.auth.conftest import AuthHarness

pytestmark = pytest.mark.integration


def _body(email: str) -> dict[str, Any]:
    return {"email": email, "markVerified": True, "markOnboarded": True}


@pytest.mark.parametrize("env", ["staging", "production"])
async def test_a_deployed_environment_does_not_route_the_demo_login(
    env: str, db_session: AsyncSession
) -> None:
    """Staging and production answer as if the route were not there, before any
    account is touched.

    The handler is called directly: a deployed environment's settings require
    managed infrastructure everywhere (TLS to Redis and PostgreSQL, Amazon S3,
    SES), so there is no honest way to start that app against the local
    services — and this gate must hold before any of them is reached.
    """
    from fastapi import Response as FastAPIResponse

    from app.core.errors import AppError
    from app.modules.auth.router import demo_login
    from app.modules.auth.schemas import DemoLoginRequest
    from tests.conftest import deployed_overrides, make_settings

    settings = make_settings(**deployed_overrides(env))
    response = FastAPIResponse()

    with pytest.raises(AppError) as refused:
        await demo_login(
            body=DemoLoginRequest(email="stranger@example.edu", mark_verified=True),
            request=None,  # type: ignore[arg-type]  # unreachable: the gate refuses first
            response=response,
            db=db_session,
            settings=settings,
            ip_hash=None,
        )

    assert refused.value.status == 404
    # Nothing was created, and no cookie was set on the way out.
    assert "set-cookie" not in response.headers
    found = await db_session.scalar(select(User).where(User.email == "stranger@example.edu"))
    assert found is None


async def test_the_demo_login_signs_a_real_student_in_outside_deployment(
    auth: AuthHarness,
) -> None:
    """In test (and local) it is a genuine sign-in: a real row, a real session."""
    response = await auth.client.post("/v1/auth/demo-login", json=_body("demo@example.edu"))
    assert response.status_code == 200, response.text
    user = response.json()["user"]
    assert user["email"] == "demo@example.edu"
    assert user["humanVerified"] is True

    stored = await auth.db.scalar(select(User).where(User.email == "demo@example.edu"))
    assert stored is not None
    assert stored.human_verified_at is not None
    # The cookie is a resolvable session, not a recognisable prefix.
    assert not auth.client.cookies["cc_session"].startswith("demo_token")
    restored = await auth.client.get("/v1/auth/session")
    assert restored.status_code == 200
    assert restored.json()["authenticated"] is True
    assert restored.json()["user"]["email"] == "demo@example.edu"


async def test_a_made_up_session_cookie_is_not_an_identity(auth: AuthHarness) -> None:
    """A cookie whose *prefix* once granted identity is a forgeable credential."""
    auth.client.cookies.set("cc_session", "demo_token_local_development")
    restored = await auth.client.get("/v1/auth/session")
    assert restored.json() == {"authenticated": False, "user": None}
    # And it opens nothing behind the guards either.
    assert (await auth.client.get("/v1/profile/me")).status_code == 401


async def test_a_long_address_still_gets_a_demo_profile(auth: AuthHarness) -> None:
    """The username is made from the part before the @, and the column holds 20
    characters. A longer address used to fail the whole sign-in with a 500."""
    email = "a.rather.long.demo.address.1793772@example.edu"
    response = await auth.client.post("/v1/auth/demo-login", json=_body(email))
    assert response.status_code == 200, response.text
    profile = (await auth.client.get("/v1/profile/me")).json()
    assert len(profile["username"]) <= 20
