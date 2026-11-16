"""Sign in with Google: ID tokens verified with google-auth against test signing keys.

The tests create an RSA key and a self-signed certificate, sign ID tokens with
it, and give the verifier a transport that serves that certificate in place of
Google's published keys. Everything else is the real verification path.
"""

from __future__ import annotations

import json
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from google.auth import crypt, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.enums import AuthProvider
from app.db.models import AuthIdentity, User
from app.modules.auth.google import GoogleTokenVerifier
from tests.auth.conftest import AuthHarness, open_harness
from tests.conftest import running_app

pytestmark = pytest.mark.integration

CLIENT_ID = "1234567890-test.apps.googleusercontent.com"
KEY_ID = "test-key-1"


@dataclass(frozen=True)
class _Keys:
    private_pem: bytes
    certificate_pem: str


def _make_keys() -> _Keys:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test-google-signer")])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    return _Keys(
        private_pem=key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ),
        certificate_pem=certificate.public_bytes(serialization.Encoding.PEM).decode(),
    )


GOOGLE_KEYS = _make_keys()
OTHER_KEYS = _make_keys()


@dataclass(frozen=True)
class _CertsResponse:
    status: int
    data: bytes


class _CertsTransport:
    """Stands in for google.auth.transport.requests.Request when fetching certs."""

    def __init__(self, status: int = 200) -> None:
        self.status = status

    def __call__(self, url: str, method: str = "GET", **_: Any) -> _CertsResponse:
        assert url.startswith("https://www.googleapis.com/oauth2/")
        body = json.dumps({KEY_ID: GOOGLE_KEYS.certificate_pem}).encode()
        return _CertsResponse(self.status, body)


def id_token_for(email: str, keys: _Keys = GOOGLE_KEYS, **claims: Any) -> str:
    now = int(time.time())
    payload: dict[str, Any] = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": claims.pop("sub", "google-subject-1"),
        "email": email,
        "email_verified": True,
        # Accounts of a Google Workspace college carry its hosted domain.
        "hd": email.rsplit("@", 1)[1].lower(),
        "iat": now,
        "exp": now + 600,
    }
    payload.update(claims)
    signer = crypt.RSASigner.from_string(keys.private_pem, KEY_ID)  # type: ignore[no-untyped-call]
    token: bytes = jwt.encode(signer, payload)  # type: ignore[no-untyped-call]
    return token.decode()


@pytest.fixture
async def google(db_engine: AsyncEngine) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine, google_client_id=CLIENT_ID):
        harness.app.state.google_verifier = GoogleTokenVerifier(CLIENT_ID, _CertsTransport())
        yield harness


async def _sign_in(harness: AuthHarness, credential: str) -> tuple[int, dict[str, Any]]:
    response = await harness.client.post("/v1/auth/google", json={"credential": credential})
    body: dict[str, Any] = response.json()
    return response.status_code, body


def _email() -> str:
    return f"student-{uuid.uuid4().hex[:8]}@example.edu"


async def test_a_valid_google_token_signs_in(google: AuthHarness) -> None:
    email = _email()
    status, body = await _sign_in(google, id_token_for(email))
    assert status == 200
    assert body["isNewUser"] is True
    assert body["user"]["email"] == email
    assert "cc_session" in google.client.cookies
    assert (await google.client.get("/v1/me")).status_code == 200

    identity = await google.db.scalar(
        select(AuthIdentity).where(AuthIdentity.provider == AuthProvider.GOOGLE)
    )
    assert identity is not None
    assert identity.subject == "google-subject-1"


async def test_google_and_email_codes_reach_the_same_account(google: AuthHarness) -> None:
    email = _email()
    by_code = await google.sign_in(email)
    google.client.cookies.clear()
    status, body = await _sign_in(google, id_token_for(email.upper()))
    assert status == 200
    assert body["isNewUser"] is False
    assert body["user"]["id"] == by_code["user"]["id"]
    assert len((await google.db.scalars(select(User))).all()) == 1


@pytest.mark.parametrize(
    ("claims", "keys"),
    [
        ({"aud": "someone-elses-client.apps.googleusercontent.com"}, GOOGLE_KEYS),
        ({"iss": "https://evil.example"}, GOOGLE_KEYS),
        ({"exp": int(time.time()) - 3600, "iat": int(time.time()) - 7200}, GOOGLE_KEYS),
        ({}, OTHER_KEYS),  # signed by a key Google didn't publish
    ],
    ids=["wrong-audience", "wrong-issuer", "expired", "wrong-signature"],
)
async def test_invalid_tokens_are_refused(
    google: AuthHarness, claims: dict[str, Any], keys: _Keys
) -> None:
    status, body = await _sign_in(google, id_token_for(_email(), keys, **claims))
    assert status == 422
    assert body["code"] == "google_token_invalid"
    assert "cc_session" not in google.client.cookies
    assert (await google.db.scalars(select(User))).all() == []


@pytest.mark.parametrize(
    ("credential", "code"),
    [
        ("not-a-jwt", "validation_failed"),  # below the schema's minimum length
        ("x" * 5000, "validation_failed"),  # above the maximum
        ("x" * 50, "google_token_invalid"),
        ("aaaaaaaa.bbbbbbbbbb.cccccccccc", "google_token_invalid"),
    ],
)
async def test_garbage_credentials_are_refused(
    google: AuthHarness, credential: str, code: str
) -> None:
    status, body = await _sign_in(google, credential)
    assert status == 422
    assert body["code"] == code


async def test_unverified_google_emails_are_refused(google: AuthHarness) -> None:
    status, body = await _sign_in(google, id_token_for(_email(), email_verified=False))
    assert status == 422
    assert body["code"] == "google_email_unverified"


async def test_a_google_account_cannot_move_to_another_email(google: AuthHarness) -> None:
    await _sign_in(google, id_token_for(_email(), sub="subject-A"))
    google.client.cookies.clear()
    status, body = await _sign_in(google, id_token_for(_email(), sub="subject-A"))
    assert status == 409
    assert body["code"] == "account_identity_mismatch"


async def test_an_email_cannot_be_taken_over_by_another_google_account(
    google: AuthHarness,
) -> None:
    email = _email()
    await _sign_in(google, id_token_for(email, sub="subject-A"))
    google.client.cookies.clear()
    status, body = await _sign_in(google, id_token_for(email, sub="subject-B"))
    assert status == 409
    assert body["code"] == "account_identity_mismatch"


async def test_google_outage_is_a_retryable_error(google: AuthHarness) -> None:
    google.app.state.google_verifier = GoogleTokenVerifier(CLIENT_ID, _CertsTransport(status=500))
    status, body = await _sign_in(google, id_token_for(_email()))
    assert status == 503
    assert body["code"] == "google_unavailable"


async def test_client_config_publishes_the_client_id(google: AuthHarness) -> None:
    response = await google.client.get("/v1/meta/client-config")
    assert response.json() == {
        "googleClientId": CLIENT_ID,
        "otp": {"codeLength": 6, "resendCooldownSeconds": 30},
        # The picker asks the server whether it will take a video at all,
        # rather than offering one and finding out on upload.
        "videoPosts": False,
        "videoMaxSeconds": 30,
    }


async def test_google_is_unavailable_when_not_configured(db_engine: AsyncEngine) -> None:
    async with running_app() as (_app, client):
        client.headers["Origin"] = "http://localhost:5173"
        config = (await client.get("/v1/meta/client-config")).json()
        assert config["googleClientId"] is None
        response = await client.post("/v1/auth/google", json={"credential": id_token_for(_email())})
    assert response.status_code == 404
    assert response.json()["code"] == "google_sign_in_unavailable"
