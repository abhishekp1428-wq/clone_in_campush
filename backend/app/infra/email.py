"""Transactional email.

Two real transports, chosen by ``EMAIL_TRANSPORT``:

* ``ses``: Amazon SES v2 (staging and production; required there by config).
* ``smtp``: any SMTP server. Locally this is Mailpit (docker compose), which
  accepts and displays every message without delivering it.

There is no "log the email instead" fallback: if delivery fails, the caller
gets ``EmailDeliveryError`` and the user sees a retryable error.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from email.message import EmailMessage as MimeMessage
from typing import TYPE_CHECKING, Protocol

import aiosmtplib
import boto3

from app.core.config import Settings
from app.core.logging import get_logger

if TYPE_CHECKING:
    from mypy_boto3_sesv2 import SESV2Client

log = get_logger(__name__)


@dataclass(frozen=True)
class OutgoingEmail:
    to: str
    subject: str
    text: str
    html: str


class EmailDeliveryError(Exception):
    pass


class EmailSender(Protocol):
    async def send(self, message: OutgoingEmail) -> None: ...


class SmtpEmailSender:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def send(self, message: OutgoingEmail) -> None:
        mime = MimeMessage()
        mime["From"] = self.settings.email_from
        mime["To"] = message.to
        mime["Subject"] = message.subject
        mime.set_content(message.text)
        mime.add_alternative(message.html, subtype="html")
        password = self.settings.smtp_password
        use_tls = self.settings.smtp_use_tls or self.settings.smtp_port == 465
        start_tls = self.settings.smtp_starttls if not use_tls else False
        try:
            log.info(
                "email_sending",
                to=message.to,
                host=self.settings.smtp_host,
                port=self.settings.smtp_port,
                use_tls=use_tls,
                start_tls=start_tls,
            )
            await aiosmtplib.send(
                mime,
                hostname=self.settings.smtp_host,
                port=self.settings.smtp_port,
                username=self.settings.smtp_username,
                password=password.get_secret_value() if password else None,
                use_tls=use_tls,
                start_tls=start_tls,
                timeout=10,
            )
            log.info("email_sent_successfully", to=message.to, subject=message.subject)
        except (aiosmtplib.SMTPException, OSError) as exc:
            log.error(
                "email_send_failed",
                to=message.to,
                transport="smtp",
                host=self.settings.smtp_host,
                port=self.settings.smtp_port,
                error_type=type(exc).__name__,
                detail=str(exc),
            )
            raise EmailDeliveryError from exc


class SesEmailSender:
    def __init__(self, settings: Settings, client: SESV2Client | None = None) -> None:
        self.settings = settings
        self.client: SESV2Client = client or boto3.client("sesv2", region_name=settings.ses_region)

    async def send(self, message: OutgoingEmail) -> None:
        def _send() -> None:
            kwargs: dict[str, object] = {}
            if self.settings.ses_configuration_set:
                kwargs["ConfigurationSetName"] = self.settings.ses_configuration_set
            self.client.send_email(
                FromEmailAddress=self.settings.email_from,
                Destination={"ToAddresses": [message.to]},
                Content={
                    "Simple": {
                        "Subject": {"Data": message.subject, "Charset": "UTF-8"},
                        "Body": {
                            "Text": {"Data": message.text, "Charset": "UTF-8"},
                            "Html": {"Data": message.html, "Charset": "UTF-8"},
                        },
                    }
                },
                **kwargs,  # type: ignore[arg-type]
            )

        try:
            await asyncio.to_thread(_send)
        except Exception as exc:  # botocore raises many client/transport error types
            log.error("email_send_failed", transport="ses", error_type=type(exc).__name__)
            raise EmailDeliveryError from exc


def build_email_sender(settings: Settings) -> EmailSender:
    if settings.email_transport == "ses":
        return SesEmailSender(settings)
    return SmtpEmailSender(settings)
