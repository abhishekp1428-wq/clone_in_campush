"""Email transports: the local outbox, and SES v2 through botocore's Stubber.

The last test is the full local sign-in path with no test doubles: the API
writes the code to the outbox, the test reads it from there (as a developer
reads it in the API's terminal), and signs in with it.
"""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any

import boto3
import pytest
from botocore.stub import Stubber
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.infra.email import (
    EmailDeliveryError,
    OutboxEmailSender,
    OutgoingEmail,
    SesEmailSender,
    build_email_sender,
    read_outbox,
)
from tests.auth.conftest import flush_test_redis
from tests.conftest import TEST_ORIGIN, deployed_overrides, make_settings, running_app
from tests.db.factories import make_college

pytestmark = pytest.mark.integration


def _message(to: str, subject: str = "Hello from tests") -> OutgoingEmail:
    return OutgoingEmail(to=to, subject=subject, text="plain body", html="<p>html body</p>")


async def test_the_outbox_keeps_each_email_as_a_file(tmp_path: Path) -> None:
    sender = OutboxEmailSender(make_settings(email_outbox_dir=str(tmp_path)))

    await sender.send(_message("student@example.edu"))

    [kept] = read_outbox(tmp_path, "student@example.edu")
    assert kept["to"] == "student@example.edu"
    assert kept["from"] == "Campus Crush <no-reply@campuscrush.local>"
    assert kept["subject"] == "Hello from tests"
    assert kept["text"] == "plain body"
    assert kept["html"] == "<p>html body</p>"


async def test_the_outbox_reads_back_newest_first_for_one_address(tmp_path: Path) -> None:
    """The browser tests wait for "the newest code to this address"."""
    sender = OutboxEmailSender(make_settings(email_outbox_dir=str(tmp_path)))
    await sender.send(_message("a@example.edu", "first"))
    await sender.send(_message("b@example.edu", "someone else's"))
    await sender.send(_message("a@example.edu", "second"))

    assert [m["subject"] for m in read_outbox(tmp_path, "a@example.edu")] == ["second", "first"]
    assert read_outbox(tmp_path / "missing", "a@example.edu") == []


async def test_an_outbox_that_cant_be_written_raises_delivery_error(tmp_path: Path) -> None:
    blocked = tmp_path / "not-a-folder"
    blocked.write_text("a file where the folder should be")
    sender = OutboxEmailSender(make_settings(email_outbox_dir=str(blocked)))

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
    assert isinstance(build_email_sender(make_settings()), OutboxEmailSender)
    ses = build_email_sender(make_settings(email_transport="ses", ses_region="ap-south-1"))
    assert isinstance(ses, SesEmailSender)


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_a_deployed_environment_refuses_the_outbox(environment: str) -> None:
    """Codes written to a file on the server would reach nobody."""
    with pytest.raises(ValueError, match="EMAIL_TRANSPORT=ses"):
        make_settings(**{**deployed_overrides(environment), "email_transport": "outbox"})


async def test_full_sign_in_through_the_outbox(db_engine: AsyncEngine, tmp_path: Path) -> None:
    await flush_test_redis()
    async with async_sessionmaker(db_engine)() as db:
        await make_college(db, "example.edu")
    email = f"e2e-{uuid.uuid4().hex[:8]}@example.edu"
    async with running_app(make_settings(email_outbox_dir=str(tmp_path))) as (_app, client):
        client.headers["Origin"] = TEST_ORIGIN
        challenge = (await client.post("/v1/auth/email/start", json={"email": email})).json()

        [sent] = read_outbox(tmp_path, email)
        match = re.fullmatch(r"(\d{6}) is your Campus Crush code", sent["subject"])
        assert match

        verified = await client.post(
            "/v1/auth/email/verify",
            json={"challengeId": challenge["challengeId"], "code": match.group(1)},
        )
        assert verified.status_code == 200
        assert (await client.get("/v1/me")).json()["email"] == email
