"""Email transports: real SMTP into Mailpit, and SES v2 through botocore's Stubber.

The last test is the full local sign-in path with no test doubles: the API
sends the code over SMTP to Mailpit, the test reads it from Mailpit's API (as a
developer would read it in the Mailpit UI), and signs in with it.
"""

from __future__ import annotations

import asyncio
import re
import uuid
from typing import Any

import boto3
import httpx
import pytest
from botocore.stub import Stubber
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.infra.email import (
    EmailDeliveryError,
    OutgoingEmail,
    SesEmailSender,
    SmtpEmailSender,
    build_email_sender,
)
from tests.auth.conftest import flush_test_redis
from tests.conftest import TEST_MAILPIT_API, TEST_ORIGIN, make_settings, running_app
from tests.db.factories import make_college

pytestmark = pytest.mark.integration


def _message(to: str) -> OutgoingEmail:
    return OutgoingEmail(
        to=to, subject="Hello from tests", text="plain body", html="<p>html body</p>"
    )


async def mailpit_messages(to: str, attempts: int = 20) -> list[dict[str, Any]]:
    """Messages Mailpit received for ``to`` (newest first), waiting briefly for delivery."""
    async with httpx.AsyncClient(base_url=TEST_MAILPIT_API, timeout=5) as client:
        for _ in range(attempts):
            response = await client.get("/search", params={"query": f'to:"{to}"'})
            response.raise_for_status()
            messages: list[dict[str, Any]] = response.json()["messages"]
            if messages:
                return messages
            await asyncio.sleep(0.1)
    return []


async def test_smtp_delivers_to_mailpit() -> None:
    to = f"smtp-{uuid.uuid4().hex[:8]}@example.edu"
    await SmtpEmailSender(make_settings()).send(_message(to))

    [summary] = await mailpit_messages(to)
    assert summary["Subject"] == "Hello from tests"
    assert summary["From"]["Address"] == "no-reply@campuscrush.local"
    async with httpx.AsyncClient(base_url=TEST_MAILPIT_API, timeout=5) as client:
        full = (await client.get(f"/message/{summary['ID']}")).json()
    assert "plain body" in full["Text"]
    assert "html body" in full["HTML"]


async def test_smtp_failure_raises_delivery_error() -> None:
    sender = SmtpEmailSender(make_settings(smtp_port=1))  # nothing listens there
    with pytest.raises(EmailDeliveryError):
        await sender.send(_message("nobody@example.edu"))


def _ses_client() -> Any:
    return boto3.client(
        "sesv2",
        region_name="ap-south-1",
        aws_access_key_id="testing",
        aws_secret_access_key="testing",
    )


async def test_ses_sends_a_multipart_email() -> None:
    client = _ses_client()
    settings = make_settings(
        email_transport="ses", ses_region="ap-south-1", ses_configuration_set="auth-mail"
    )
    with Stubber(client) as stubber:
        stubber.add_response(
            "send_email",
            {"MessageId": "m-1"},
            {
                "FromEmailAddress": settings.email_from,
                "Destination": {"ToAddresses": ["student@example.edu"]},
                "Content": {
                    "Simple": {
                        "Subject": {"Data": "Hello from tests", "Charset": "UTF-8"},
                        "Body": {
                            "Text": {"Data": "plain body", "Charset": "UTF-8"},
                            "Html": {"Data": "<p>html body</p>", "Charset": "UTF-8"},
                        },
                    }
                },
                "ConfigurationSetName": "auth-mail",
            },
        )
        await SesEmailSender(settings, client).send(_message("student@example.edu"))
        stubber.assert_no_pending_responses()


async def test_ses_errors_raise_delivery_error() -> None:
    client = _ses_client()
    settings = make_settings(email_transport="ses", ses_region="ap-south-1")
    with Stubber(client) as stubber:
        stubber.add_client_error("send_email", "MessageRejected", "Email address is not verified.")
        with pytest.raises(EmailDeliveryError):
            await SesEmailSender(settings, client).send(_message("student@example.edu"))


def test_transport_is_chosen_by_configuration() -> None:
    assert isinstance(build_email_sender(make_settings()), SmtpEmailSender)
    ses = build_email_sender(make_settings(email_transport="ses", ses_region="ap-south-1"))
    assert isinstance(ses, SesEmailSender)


async def test_full_sign_in_through_mailpit(db_engine: AsyncEngine) -> None:
    await flush_test_redis()
    async with async_sessionmaker(db_engine)() as db:
        await make_college(db, "example.edu")
    email = f"e2e-{uuid.uuid4().hex[:8]}@example.edu"
    async with running_app(make_settings()) as (_app, client):
        client.headers["Origin"] = TEST_ORIGIN
        challenge = (await client.post("/v1/auth/email/start", json={"email": email})).json()

        [summary] = await mailpit_messages(email)
        match = re.fullmatch(r"(\d{6}) is your Campus Crush code", summary["Subject"])
        assert match

        verified = await client.post(
            "/v1/auth/email/verify",
            json={"challengeId": challenge["challengeId"], "code": match.group(1)},
        )
        assert verified.status_code == 200
        assert (await client.get("/v1/me")).json()["email"] == email
