"""Transactional email.

Two transports, chosen by ``EMAIL_TRANSPORT``:

* ``ses``: Amazon SES v2. Staging and production require it; config refuses
  anything else there.
* ``outbox``: local development and tests. Each email is written as a JSON file
  to ``EMAIL_OUTBOX_DIR`` and logged with its recipient and subject, so a
  developer reads a sign-in code in the API's terminal and the browser tests
  read it from the file. Nothing leaves the machine and nothing else has to run.
  The log policy shows the recipient and subject under ``APP_ENV=local`` only
  (``core.logging``), and a deployed environment refuses this transport.

The outbox is a transport of its own, never a fallback for SES: if delivery
fails, the caller gets ``EmailDeliveryError`` and the user sees a retryable
error.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol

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


class OutboxEmailSender:
    """Writes each email to a folder instead of sending it (local and tests only).

    One JSON file per email, named so that sorting by name is sending order. The
    file is written under a temporary name and renamed, so a reader never sees
    half of one.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.directory = Path(settings.email_outbox_dir)

    async def send(self, message: OutgoingEmail) -> None:
        record = {
            "to": message.to,
            "from": self.settings.email_from,
            "subject": message.subject,
            "text": message.text,
            "html": message.html,
            "sentAt": datetime.now(UTC).isoformat(),
        }
        name = f"{time.time_ns():020d}-{uuid.uuid4().hex[:8]}.json"

        def _write() -> Path:
            self.directory.mkdir(parents=True, exist_ok=True)
            final = self.directory / name
            partial = self.directory / f"{name}.partial"
            partial.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
            partial.replace(final)
            return final

        try:
            written = await asyncio.to_thread(_write)
        except OSError as exc:
            log.error("email_send_failed", transport="outbox", error_type=type(exc).__name__)
            raise EmailDeliveryError from exc
        # The subject carries the sign-in code, which is the point locally. This
        # transport can't run deployed (config refuses it), and anywhere but
        # APP_ENV=local the log policy masks the recipient and the subject.
        log.info("email_written", to=message.to, subject=message.subject, file=str(written))


def read_outbox(directory: Path | str, to: str) -> list[dict[str, Any]]:
    """Everything the outbox holds for ``to``, newest first."""
    folder = Path(directory)
    if not folder.is_dir():
        return []
    found: list[dict[str, Any]] = []
    for path in sorted(folder.glob("*.json"), reverse=True):
        record: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        if str(record.get("to", "")).lower() == to.lower():
            found.append(record)
    return found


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
    return OutboxEmailSender(settings)
