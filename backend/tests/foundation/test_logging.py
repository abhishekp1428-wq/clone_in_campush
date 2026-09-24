"""Sensitive values never reach the logs."""

from __future__ import annotations

import json
import logging

import pytest

from app.core.logging import REDACTED, configure_logging, get_logger, redact_sensitive


def test_redaction_processor_masks_sensitive_keys() -> None:
    event = redact_sensitive(
        None,
        "info",
        {
            "event": "login",
            "otp": "123456",
            "password": "pw",
            "session_token": "abc",
            "custom_red_flag": "private words",
            "birth_date": "2004-01-01",
            "nested": {"Authorization": "Bearer x", "safe": 1},
            "error_code": "code_invalid",
            "path": "/v1/auth",
        },
    )
    assert event["otp"] == REDACTED
    assert event["password"] == REDACTED
    assert event["session_token"] == REDACTED
    assert event["custom_red_flag"] == REDACTED
    assert event["birth_date"] == REDACTED
    assert event["nested"] == {"Authorization": REDACTED, "safe": 1}
    assert event["error_code"] == "code_invalid"
    assert event["path"] == "/v1/auth"


def test_json_logs_are_redacted_end_to_end(capsys: pytest.CaptureFixture[str]) -> None:
    configure_logging(level="INFO", fmt="json", app_name="test", environment="test")
    get_logger("test").info("otp_sent", otp="999999", email_domain="example.edu")
    logging.getLogger("third.party").info("plain stdlib line")
    lines = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    sent = next(line for line in lines if line["event"] == "otp_sent")
    assert sent["otp"] == REDACTED
    assert "999999" not in json.dumps(lines)
    assert any(line["event"] == "plain stdlib line" for line in lines)
