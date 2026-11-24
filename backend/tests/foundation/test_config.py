"""Configuration validation: bad configuration must stop startup."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from app.core.config import AppEnv, Settings
from tests.conftest import (
    TEST_DATABASE_URL,
    TEST_LIVENESS_ROLE_ARN,
    TEST_REDIS_URL,
    deployed_overrides,
    make_settings,
)


def test_valid_test_configuration_loads() -> None:
    settings = make_settings()
    assert settings.app_env is AppEnv.TEST
    assert settings.cors_allowed_origins == ["http://localhost:5173"]


def _settings_from(values: dict[str, Any]) -> Settings:
    return Settings(_env_file=None, **values)


def test_missing_database_url_fails() -> None:
    with pytest.raises(ValidationError, match="database_url"):
        _settings_from({"app_env": "test", "redis_url": TEST_REDIS_URL})


def test_missing_app_env_fails() -> None:
    with pytest.raises(ValidationError, match="app_env"):
        _settings_from({"database_url": TEST_DATABASE_URL, "redis_url": TEST_REDIS_URL})


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("app_env", "prod"),
        ("database_url", "postgresql://user:pw@localhost/db"),  # wrong driver
        ("redis_url", "http://localhost:6379"),
        ("cors_allowed_origins", "*"),
        ("cors_allowed_origins", "localhost:5173"),
        ("cors_allowed_origins", "http://localhost:5173/"),
        ("log_level", "LOUD"),
        ("request_max_body_bytes", "10"),
    ],
)
def test_invalid_values_fail(field: str, value: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(**{field: value})


def test_comma_separated_origins() -> None:
    settings = make_settings(cors_allowed_origins="http://localhost:5173, http://127.0.0.1:5173")
    assert settings.cors_allowed_origins == ["http://localhost:5173", "http://127.0.0.1:5173"]


@pytest.mark.parametrize("env", ["staging", "production"])
def test_deployed_environments_require_tls_and_https(env: str) -> None:
    valid = deployed_overrides(env)
    with pytest.raises(ValidationError, match="https"):
        make_settings(**{**valid, "cors_allowed_origins": "http://app.example.com"})
    with pytest.raises(ValidationError, match="rediss"):
        make_settings(**{**valid, "redis_url": "redis://cache.example.com:6379"})
    with pytest.raises(ValidationError, match="TLS to PostgreSQL"):
        make_settings(
            **{**valid, "database_url": "postgresql+asyncpg://a:b@db.example.com:5432/cc"}
        )
    with pytest.raises(ValidationError, match="DATABASE_ECHO"):
        make_settings(**{**valid, "database_echo": True})
    settings = make_settings(**valid)
    assert settings.effective_log_format == "json"
    assert settings.effective_docs_enabled is (env != "production")


@pytest.mark.parametrize("env", ["staging", "production"])
def test_deployed_environments_refuse_the_shipped_payment_placeholders(env: str) -> None:
    """The placeholders exist so local development needs no Razorpay account.
    A deployed environment on them would check payments and webhooks against
    secrets Razorpay never signs with."""
    valid = deployed_overrides(env)
    with pytest.raises(ValidationError, match="RAZORPAY_KEY_ID"):
        make_settings(**{**valid, "razorpay_key_id": "rzp_test_campus_crush_key"})
    with pytest.raises(ValidationError, match="RAZORPAY_KEY_SECRET"):
        make_settings(**{**valid, "razorpay_key_secret": "test_razorpay_secret_key_123456789"})
    with pytest.raises(ValidationError, match="RAZORPAY_WEBHOOK_SECRET"):
        make_settings(**{**valid, "razorpay_webhook_secret": "short"})
    # Local development keeps working on the placeholders.
    assert make_settings(app_env="local").razorpay_key_id.startswith("rzp_test")


@pytest.mark.parametrize("env", ["staging", "production"])
def test_deployed_environments_refuse_simulated_payments(env: str) -> None:
    """Simulated payments skip Razorpay and its signature check. Left on in a
    deployment, any student could grant themselves a plan without paying."""
    with pytest.raises(ValidationError, match="RAZORPAY_SIMULATE_LOCAL=false"):
        make_settings(**{**deployed_overrides(env), "razorpay_simulate_local": True})
    # Local development has no Razorpay account, so it may simulate.
    assert make_settings(app_env="local", razorpay_simulate_local=True).razorpay_simulate_local


def test_staging_runs_on_razorpay_test_keys_and_production_only_on_live_ones() -> None:
    """Staging is the rehearsal on real phones: Checkout works and no money
    moves. On production a test key would grant every student a plan for a
    payment that never happened."""
    test_keys = {
        "razorpay_key_id": "rzp_test_Ab12Cd34Ef56Gh",
        "razorpay_key_secret": "Xy9TestLooksRandom0aBc",  # real secrets are random
    }
    staging = make_settings(**{**deployed_overrides("staging"), **test_keys})
    assert staging.razorpay_key_id.startswith("rzp_test_")
    with pytest.raises(ValidationError, match="live RAZORPAY_KEY_ID"):
        make_settings(**{**deployed_overrides("production"), **test_keys})


@pytest.mark.parametrize("env", ["staging", "production"])
def test_private_backing_services_skip_tls_but_must_really_be_private(env: str) -> None:
    """A self-hosted box runs PostgreSQL and Valkey as containers on its own
    network, where there is no network to encrypt. The promise is topological,
    so it is checked: a host anything off the machine could resolve still needs
    TLS, however BACKING_SERVICES is set."""
    private = {
        **deployed_overrides(env),
        "backing_services": "private",
        "database_url": "postgresql+asyncpg://app:pw@postgres:5432/campus_crush",
        "redis_url": "redis://valkey:6379/0",
    }
    settings = make_settings(**private)
    assert settings.backing_services == "private"
    # A private address literal is as private as a container name.
    assert make_settings(
        **{**private, "database_url": "postgresql+asyncpg://app:pw@10.0.0.5:5432/campus_crush"}
    )
    for field, value in (
        ("database_url", "postgresql+asyncpg://app:pw@db.example.com:5432/cc"),
        ("redis_url", "redis://cache.upstash.io:6379"),
    ):
        with pytest.raises(ValidationError, match="reachable from outside this host"):
            make_settings(**{**private, field: value})


def test_development_and_local_accept_plain_connections() -> None:
    real_providers = {
        "liveness_provider": "aws_rekognition",
        "liveness_region": "ap-south-1",
        "liveness_client_role_arn": TEST_LIVENESS_ROLE_ARN,
        "media_moderation_provider": "aws_rekognition",
        "media_moderation_region": "ap-south-1",
        # Only local and test may use the outbox.
        "email_transport": "ses",
        "ses_region": "ap-south-1",
    }
    for env in ("local", "development", "test"):
        assert make_settings(app_env=env, **real_providers).app_env.value == env


def test_secrets_are_not_printed() -> None:
    settings = make_settings()
    rendered = repr(settings) + str(settings.model_dump())
    assert "campus_crush_local_only" not in rendered
