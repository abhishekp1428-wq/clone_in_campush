"""College membership is decided by the server from a proven address."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import MembershipMethod
from app.db.models import (
    AuditLog,
    College,
    CollegeDomain,
    CollegeMembership,
    CollegeVerification,
)
from app.modules.auth.google import GoogleTokenVerifier
from tests.auth.conftest import AuthHarness, open_harness
from tests.auth.test_google import CLIENT_ID, _CertsTransport, id_token_for
from tests.db.factories import make_college

pytestmark = pytest.mark.integration


def _email(domain: str = "example.edu") -> str:
    return f"student-{uuid.uuid4().hex[:8]}@{domain}"


async def _start(auth: AuthHarness, email: str) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post("/v1/auth/email/start", json={"email": email})
    return response.status_code, response.json()


# --- who can get a code ----------------------------------------------------------


@pytest.mark.parametrize(
    "email",
    [
        "someone@gmail.com",
        "student@cs.example.edu",  # subdomains don't count
        "student@example.edu.evil.com",
        "student@notexample.edu",
    ],
)
async def test_any_address_may_join_but_proves_no_college(auth: AuthHarness, email: str) -> None:
    """A student whose college hasn't issued them an address yet can still make
    an account. What they cannot do is walk in: with no membership the app is
    shut to them until an operator approves their college ID."""
    status, _ = await _start(auth, email)
    assert status == 200
    assert [message.to for message in auth.mail.sent] == [email]

    await auth.sign_in(email)
    membership = await auth.client.get("/v1/me/college")
    assert membership.status_code == 403
    assert membership.json()["code"] == "college_verification_required"


async def test_a_deactivated_domain_stops_proving_the_college(auth: AuthHarness) -> None:
    """The address still works to sign in — it is an address like any other now
    — but it no longer says which college anyone is at."""
    await auth.db.execute(update(CollegeDomain).values(is_active=False))
    await auth.db.commit()
    email = _email()
    assert (await _start(auth, email))[0] == 200
    await auth.sign_in(email)
    assert (await auth.client.get("/v1/me/college")).status_code == 403


async def test_a_deactivated_college_stops_proving_the_college(auth: AuthHarness) -> None:
    await auth.db.execute(update(College).values(is_active=False))
    await auth.db.commit()
    email = _email()
    assert (await _start(auth, email))[0] == 200
    await auth.sign_in(email)
    assert (await auth.client.get("/v1/me/college")).status_code == 403


async def test_a_domain_deactivated_after_the_code_was_sent_blocks_sign_in(
    auth: AuthHarness,
) -> None:
    email = _email()
    challenge = await auth.start(email)
    await auth.db.execute(update(CollegeDomain).values(is_active=False))
    await auth.db.commit()
    response = await auth.client.post(
        "/v1/auth/email/verify",
        json={"challengeId": challenge["challengeId"], "code": auth.mail.last_code(email)},
    )
    # They are signed in — the code was theirs — but the domain no longer
    # proves a college, so no membership is recorded and the app stays shut.
    assert response.status_code == 200, response.text
    assert response.json()["user"]["college"] is None
    assert (await auth.client.get("/v1/me/college")).status_code == 403


# --- what a sign-in records ------------------------------------------------------------


async def test_a_code_sign_in_records_the_membership(auth: AuthHarness) -> None:
    email = _email()
    result = await auth.sign_in(email)

    assert result["user"]["college"] == {
        "id": result["user"]["college"]["id"],
        "slug": "test-college",
        "name": "Test College",
        "city": "Gwalior",
    }
    membership = await auth.db.scalar(select(CollegeMembership))
    assert membership is not None
    assert membership.verified_email == email
    assert membership.method is MembershipMethod.EMAIL_OTP
    verification = await auth.db.scalar(select(CollegeVerification))
    assert verification is not None
    assert verification.email == email
    assert verification.otp_challenge_id is not None
    assert await auth.db.scalar(select(AuditLog).where(AuditLog.action == "college.verified"))


async def test_each_sign_in_is_recorded_but_membership_stays_single(auth: AuthHarness) -> None:
    email = _email()
    await auth.sign_in(email)
    auth.client.cookies.clear()
    await auth.sign_in(email)
    assert await auth.db.scalar(select(func.count()).select_from(CollegeMembership)) == 1
    assert await auth.db.scalar(select(func.count()).select_from(CollegeVerification)) == 2


async def test_session_and_me_report_the_college(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    session = (await auth.client.get("/v1/auth/session")).json()
    me = (await auth.client.get("/v1/me")).json()
    assert session["user"]["college"]["slug"] == "test-college"
    assert me["college"] == session["user"]["college"]


# --- Google ------------------------------------------------------------------------


@pytest.fixture
async def google(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine, google_client_id=CLIENT_ID):
        harness.app.state.google_verifier = GoogleTokenVerifier(CLIENT_ID, _CertsTransport())
        yield harness


async def _google(harness: AuthHarness, credential: str) -> tuple[int, dict[str, Any]]:
    response = await harness.client.post("/v1/auth/google", json={"credential": credential})
    return response.status_code, response.json()


async def test_a_workspace_account_of_the_college_signs_in(google: AuthHarness) -> None:
    status, body = await _google(google, id_token_for(_email()))
    assert status == 200
    assert body["user"]["college"]["slug"] == "test-college"
    membership = await google.db.scalar(select(CollegeMembership))
    assert membership is not None
    assert membership.method is MembershipMethod.GOOGLE_HOSTED_DOMAIN


@pytest.mark.parametrize(
    "hd",
    [None, "other.edu", "gmail.com"],
    ids=["personal-account-with-college-address", "other-workspace", "consumer"],
)
async def test_google_accounts_not_managed_by_the_college_are_refused(
    google: AuthHarness, hd: str | None
) -> None:
    claims: dict[str, Any] = {"hd": hd}
    status, body = await _google(google, id_token_for(_email(), **claims))
    assert status == 403
    assert body["code"] == "google_account_not_college"
    assert await google.db.scalar(select(func.count()).select_from(CollegeMembership)) == 0


async def test_google_needs_a_college_address(google: AuthHarness) -> None:
    email = _email("gmail.com")
    status, body = await _google(google, id_token_for(email, hd="gmail.com"))
    assert (status, body["code"]) == (403, "college_email_required")


async def test_google_can_be_turned_off_for_a_domain(google: AuthHarness) -> None:
    await google.db.execute(update(CollegeDomain).values(allow_google_sign_in=False))
    await google.db.commit()
    status, body = await _google(google, id_token_for(_email()))
    assert (status, body["code"]) == (403, "google_account_not_college")


# --- member-only endpoints ---------------------------------------------------------------


async def test_my_college_needs_a_session(auth: AuthHarness) -> None:
    response = await auth.client.get("/v1/me/college")
    assert response.status_code == 401


async def test_my_college_returns_the_verified_membership(auth: AuthHarness) -> None:
    email = _email()
    await auth.sign_in(email)
    body = (await auth.client.get("/v1/me/college")).json()
    assert body["college"]["slug"] == "test-college"
    assert body["verifiedEmail"] == email
    assert body["method"] == "email_otp"


async def test_a_deactivated_college_loses_member_access(auth: AuthHarness) -> None:
    await auth.sign_in(_email())
    await auth.db.execute(update(College).values(is_active=False))
    await auth.db.commit()
    response = await auth.client.get("/v1/me/college")
    assert response.status_code == 403
    assert response.json()["code"] == "college_verification_required"


# --- the public list ---------------------------------------------------------------------


async def test_supported_colleges_are_public(auth: AuthHarness) -> None:
    await make_college(auth.db, "second.edu", slug="second-college", google=False)
    await make_college(auth.db, "closed.edu", slug="closed-college", college_active=False)
    await make_college(auth.db, "retired.edu", slug="retired-domain", domain_active=False)
    del auth.client.headers["Origin"]

    colleges = (await auth.client.get("/v1/colleges")).json()["colleges"]

    by_slug = {college["slug"]: college for college in colleges}
    assert set(by_slug) == {"test-college", "second-college", "retired-domain"}
    assert by_slug["test-college"]["emailDomains"] == ["example.edu"]
    assert by_slug["test-college"]["googleSignIn"] is True
    assert by_slug["second-college"]["googleSignIn"] is False
    assert by_slug["retired-domain"]["emailDomains"] == []
