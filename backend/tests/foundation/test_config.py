"""Configuration validation: bad configuration must stop startup."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from app.core.config import AppEnv, Settings
from tests.conftest import TEST_DATABASE_URL, TEST_REDIS_URL, make_settings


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


def test_production_requires_https_origins_and_tls_redis() -> None:
    with pytest.raises(ValidationError, match="https"):
        make_settings(
            app_env="production",
            cors_allowed_origins="http://app.example.com",
            redis_url="rediss://cache.example.com:6379",
        )
    with pytest.raises(ValidationError, match="rediss"):
        make_settings(app_env="production", cors_allowed_origins="https://app.example.com")
    settings = make_settings(
        app_env="production",
        cors_allowed_origins="https://app.example.com",
        redis_url="rediss://cache.example.com:6379",
    )
    assert settings.effective_docs_enabled is False
    assert settings.effective_log_format == "json"


def test_secrets_are_not_printed() -> None:
    settings = make_settings()
    rendered = repr(settings) + str(settings.model_dump())
    assert "campus_crush_local_only" not in rendered
