"""A server refuses to start with a setting that would leak into its logs, and
the refusal itself never prints the value it refused."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from tests.conftest import deployed_overrides, make_settings


@pytest.mark.parametrize("environment", ["staging", "production"])
@pytest.mark.parametrize(
    ("setting", "value", "named"),
    [
        # Libraries log request and response bodies at DEBUG: an email's text,
        # temporary AWS credentials, every WebSocket frame.
        ("log_level", "DEBUG", "LOG_LEVEL"),
        # The outbox logs each email's recipient and subject (the sign-in code).
        ("email_transport", "outbox", "EMAIL_TRANSPORT=ses"),
        # SQLAlchemy's echo logs every statement with its parameters.
        ("database_echo", True, "DATABASE_ECHO"),
    ],
)
def test_a_server_refuses_a_setting_that_leaks_into_logs(
    environment: str, setting: str, value: Any, named: str
) -> None:
    with pytest.raises(ValidationError, match=named):
        make_settings(**{**deployed_overrides(environment), setting: value})


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_a_server_runs_at_info(environment: str) -> None:
    assert make_settings(**deployed_overrides(environment), log_level="INFO").log_level == "INFO"


@pytest.mark.parametrize("environment", ["local", "test", "development"])
def test_debug_stays_available_off_the_servers(environment: str) -> None:
    real_providers = {
        "liveness_provider": "aws_rekognition",
        "liveness_region": "ap-south-1",
        "liveness_client_role_arn": "arn:aws:iam::123456789012:role/campus-crush-liveness-client",
        "media_moderation_provider": "aws_rekognition",
        "media_moderation_region": "ap-south-1",
    }
    extra = real_providers if environment == "development" else {}
    assert make_settings(app_env=environment, log_level="DEBUG", **extra).log_level == "DEBUG"


@pytest.mark.parametrize(
    ("setting", "secret"),
    [
        ("auth_secret", "short-but-real-HIDDENVAL-9d2"),
        ("database_url", "postgresql://app:db-password-HIDDENVAL-41f@db.internal:5432/cc"),
        ("field_encryption_keys", "no-colon-key-HIDDENVAL-77b"),
        ("redis_url", "http://:redis-password-HIDDENVAL-0ce@cache:6379"),
    ],
)
def test_a_refused_value_is_never_printed(setting: str, secret: str) -> None:
    """A startup failure is printed to the container's log: it names the
    variable and says why, and never repeats what was set."""
    with pytest.raises(ValidationError) as refused:
        make_settings(**{setting: secret})
    printed = str(refused.value) + repr(refused.value)
    assert setting in printed
    assert "HIDDENVAL" not in printed
