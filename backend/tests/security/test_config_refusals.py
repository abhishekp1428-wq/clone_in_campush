"""Only local and test may start with a setting that would leak into logs or
files, and a refusal never prints the value it refused."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from tests.conftest import deployed_overrides, make_settings

# What `development` needs to be valid otherwise: it is an AWS environment.
_DEVELOPMENT = {
    "app_env": "development",
    "liveness_provider": "aws_rekognition",
    "liveness_region": "ap-south-1",
    "liveness_client_role_arn": "arn:aws:iam::123456789012:role/campus-crush-liveness-client",
    "media_moderation_provider": "aws_rekognition",
    "media_moderation_region": "ap-south-1",
    "email_transport": "ses",
    "ses_region": "ap-south-1",
}


def _valid(environment: str) -> dict[str, Any]:
    return dict(_DEVELOPMENT) if environment == "development" else deployed_overrides(environment)


@pytest.mark.parametrize("environment", ["development", "staging", "production"])
@pytest.mark.parametrize(
    ("setting", "value", "named"),
    [
        # Libraries log request and response bodies at DEBUG: an email's text,
        # temporary AWS credentials, a photo's EXIF, every WebSocket frame.
        ("log_level", "DEBUG", "LOG_LEVEL"),
        # The outbox writes each email, sign-in code included, to a file.
        ("email_transport", "outbox", "EMAIL_TRANSPORT=ses"),
        # SQLAlchemy's echo prints every statement from its own handler.
        ("database_echo", True, "DATABASE_ECHO"),
    ],
)
def test_only_local_and_test_may_use_a_setting_that_leaks(
    environment: str, setting: str, value: Any, named: str
) -> None:
    """An allowlist: every environment but local and test refuses these."""
    with pytest.raises(ValidationError, match=named):
        make_settings(**{**_valid(environment), setting: value})


@pytest.mark.parametrize("environment", ["development", "staging", "production"])
def test_everywhere_else_runs_at_info(environment: str) -> None:
    assert make_settings(**_valid(environment), log_level="INFO").log_level == "INFO"


@pytest.mark.parametrize("environment", ["local", "test"])
def test_local_and_test_keep_debug_the_outbox_and_echo(environment: str) -> None:
    settings = make_settings(
        app_env=environment, log_level="DEBUG", email_transport="outbox", database_echo=True
    )
    assert (settings.log_level, settings.email_transport, settings.database_echo) == (
        "DEBUG",
        "outbox",
        True,
    )


@pytest.mark.parametrize(
    ("environment", "hidden"),
    [("local", False), ("test", False), ("development", True), ("staging", True)],
)
def test_sql_parameters_are_hidden_outside_local_and_test(environment: str, hidden: bool) -> None:
    from app.db.database import Database

    settings = make_settings(
        **(
            _valid(environment)
            if environment not in ("local", "test")
            else {"app_env": environment}
        )
    )
    engine = Database(settings).engine.sync_engine
    assert engine.hide_parameters is hidden


def test_echo_never_reaches_the_engine_outside_local_and_test() -> None:
    """Even a Settings that skipped validation can't turn SQL echo on there."""
    from app.db.database import Database

    settings = make_settings(**_DEVELOPMENT).model_copy(update={"database_echo": True})
    assert Database(settings).engine.sync_engine.echo is False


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
