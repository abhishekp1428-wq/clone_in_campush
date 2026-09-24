"""Typed, validated configuration.

Every setting the API reads comes from here. Business code receives a
``Settings`` object (via ``request.app.state.settings`` or dependency
injection) and never reads ``os.environ`` directly.

Values come from environment variables (and, for local development only, an
optional ``backend/.env`` file). Invalid or missing required values stop the
process at startup with a readable error.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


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
        env_file=".env",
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
            if self.database_echo:
                raise ValueError("DATABASE_ECHO must be off outside local development")
        return self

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
