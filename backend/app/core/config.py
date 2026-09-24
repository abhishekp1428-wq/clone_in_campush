"""Typed, validated configuration.

Every setting the API reads comes from here. Business code receives a
``Settings`` object (via ``request.app.state.settings`` or dependency
injection) and never reads ``os.environ`` directly. Modules that need several
related values expose a small typed view built from ``Settings`` (for example
``app/modules/auth/config.py``).

Values come from environment variables. For local development only, an
optional ``backend/.env`` file is also read (it is gitignored and excluded from
the container image). In staging and production every value comes from the
task definition and AWS Secrets Manager. Invalid or missing required values
stop the process at startup with an error that names the variable but never
prints a secret.

Variables are documented in ``docs/production/phase-03/ENVIRONMENT.md`` and
``backend/.env.example``.
"""

from __future__ import annotations

from enum import StrEnum
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
LOCAL_ENV_FILE = BACKEND_ROOT / ".env"


class AppEnv(StrEnum):
    LOCAL = "local"
    TEST = "test"
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"

    @property
    def is_deployed(self) -> bool:
        """Staging and production run on managed infrastructure with real users' data."""
        return self in (AppEnv.STAGING, AppEnv.PRODUCTION)


LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]


def _split_csv(value: object) -> object:
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return value


class Settings(BaseSettings):
    """The API's configuration. Field names map to upper-case environment variables."""

    model_config = SettingsConfigDict(
        env_file=LOCAL_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        frozen=True,
    )

    # --- application -----------------------------------------------------------------
    app_env: AppEnv
    app_name: str = "campus-crush-api"
    app_version: str = "0.1.0"
    log_level: LogLevel = "INFO"
    log_format: Literal["json", "console"] | None = None
    docs_enabled: bool | None = None
    request_max_body_bytes: int = Field(default=1_048_576, ge=1_024, le=10_485_760)

    # --- web security -----------------------------------------------------------------
    cors_allowed_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)

    # --- database ---------------------------------------------------------------------
    database_url: SecretStr
    database_pool_size: int = Field(default=10, ge=1, le=100)
    database_max_overflow: int = Field(default=5, ge=0, le=100)
    database_connect_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    database_echo: bool = False

    # --- redis / valkey ---------------------------------------------------------------
    redis_url: SecretStr
    redis_timeout_seconds: float = Field(default=2.0, gt=0, le=30)

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def _parse_origins(cls, value: object) -> object:
        return _split_csv(value)

    @field_validator("cors_allowed_origins")
    @classmethod
    def _validate_origins(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            if origin == "*":
                raise ValueError("wildcard CORS origin is not allowed (credentials are used)")
            if not origin.startswith(("http://", "https://")) or origin.endswith("/"):
                raise ValueError(f"invalid CORS origin {origin!r}: use scheme://host[:port]")
        return origins

    @field_validator("database_url")
    @classmethod
    def _validate_database_url(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith("postgresql+asyncpg://"):
            raise ValueError("DATABASE_URL must use the postgresql+asyncpg:// driver")
        return value

    @field_validator("redis_url")
    @classmethod
    def _validate_redis_url(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith(("redis://", "rediss://")):
            raise ValueError("REDIS_URL must start with redis:// or rediss://")
        return value

    @model_validator(mode="after")
    def _validate_for_environment(self) -> Self:
        if self.app_env.is_deployed:
            insecure = [o for o in self.cors_allowed_origins if not o.startswith("https://")]
            if insecure:
                raise ValueError(f"{self.app_env} requires https CORS origins, got {insecure}")
            if not self.redis_url.get_secret_value().startswith("rediss://"):
                raise ValueError(f"{self.app_env} requires TLS to Redis (rediss://)")
            query = urlsplit(self.database_url.get_secret_value()).query
            if "ssl=require" not in query and "ssl=verify-full" not in query:
                raise ValueError(
                    f"{self.app_env} requires TLS to PostgreSQL "
                    "(add ?ssl=require or ?ssl=verify-full to DATABASE_URL)"
                )
            if self.database_echo:
                raise ValueError("DATABASE_ECHO must be off outside local development")
        return self

    def safe_summary(self) -> dict[str, object]:
        """Non-secret configuration facts for the startup log (hosts without credentials)."""
        database = urlsplit(self.database_url.get_secret_value())
        redis = urlsplit(self.redis_url.get_secret_value())
        return {
            "app_env": self.app_env.value,
            "app_version": self.app_version,
            "log_format": self.effective_log_format,
            "docs_enabled": self.effective_docs_enabled,
            "cors_allowed_origins": self.cors_allowed_origins,
            "database_host": database.hostname,
            "database_name": database.path.lstrip("/"),
            "redis_host": redis.hostname,
            "redis_tls": redis.scheme == "rediss",
        }

    # --- derived values -----------------------------------------------------------------
    @property
    def effective_log_format(self) -> Literal["json", "console"]:
        if self.log_format is not None:
            return self.log_format
        return "console" if self.app_env is AppEnv.LOCAL else "json"

    @property
    def effective_docs_enabled(self) -> bool:
        if self.docs_enabled is not None:
            return self.docs_enabled
        return self.app_env is not AppEnv.PRODUCTION

    @property
    def is_production(self) -> bool:
        return self.app_env is AppEnv.PRODUCTION


def load_settings() -> Settings:
    """Reads the configuration from the environment. Raises on invalid configuration."""
    return Settings()
