"""CSRF defence (trusted Origin on state-changing requests) and CORS."""

from __future__ import annotations

import pytest

from tests.auth.conftest import AuthHarness
from tests.conftest import TEST_ORIGIN

pytestmark = pytest.mark.integration

_START = "/v1/auth/email/start"
_BODY = {"email": "someone@example.edu"}


async def test_requests_without_an_origin_are_refused(auth: AuthHarness) -> None:
    del auth.client.headers["Origin"]
    response = await auth.client.post(_START, json=_BODY)
    assert response.status_code == 403
    assert response.json()["code"] == "origin_missing"
    assert auth.mail.sent == []


@pytest.mark.parametrize(
    "origin",
    ["https://evil.example", "http://localhost:5174", "null", "http://localhost:5173.evil.example"],
)
async def test_requests_from_other_origins_are_refused(auth: AuthHarness, origin: str) -> None:
    response = await auth.client.post(_START, json=_BODY, headers={"Origin": origin})
    assert response.status_code == 403
    assert response.json()["code"] == "origin_not_allowed"
    assert auth.mail.sent == []


async def test_logout_is_protected_too(auth: AuthHarness) -> None:
    response = await auth.client.post("/v1/auth/logout", headers={"Origin": "https://evil.example"})
    assert response.status_code == 403


async def test_referer_is_accepted_when_origin_is_absent(auth: AuthHarness) -> None:
    del auth.client.headers["Origin"]
    response = await auth.client.post(
        _START, json=_BODY, headers={"Referer": f"{TEST_ORIGIN}/login"}
    )
    assert response.status_code == 200


async def test_safe_methods_need_no_origin(auth: AuthHarness) -> None:
    del auth.client.headers["Origin"]
    assert (await auth.client.get("/v1/auth/session")).status_code == 200


async def test_cors_preflight_allows_the_app_with_credentials(auth: AuthHarness) -> None:
    response = await auth.client.options(
        _START,
        headers={
            "Origin": TEST_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-request-id",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == TEST_ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"


async def test_cors_preflight_ignores_other_origins(auth: AuthHarness) -> None:
    response = await auth.client.options(
        _START,
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in response.headers
