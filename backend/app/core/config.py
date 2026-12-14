"""Typed, validated configuration.

Every setting the API reads comes from here. Business code receives a
``Settings`` object (via ``request.app.state.settings`` or dependency
injection) and never reads ``os.environ`` directly.

Values come from environment variables. For local development only, an
optional ``backend/.env`` file is also read (it is gitignored and excluded from
the container image). In staging and production every value comes from the
deployment's own configuration — a task definition and AWS Secrets Manager on
AWS, or the host's own environment file on a self-hosted box — and never from a
file baked into the image. Invalid or missing required values stop the process
at startup with an error that names the variable but never prints a secret.

Variables are documented in ``docs/03-engineering/build-phases/phase-03/ENVIRONMENT.md`` and
``backend/.env.example``.
"""

from __future__ import annotations

import ipaddress
import re
from enum import StrEnum
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from app.core.crypto import parse_keyring

BACKEND_ROOT = Path(__file__).resolve().parents[2]
_BUCKET = re.compile(r"^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$")
MEBIBYTE = 1024 * 1024
# What the settings ship with, so local development needs no Razorpay account.
# Matched exactly: a real secret is random and may well contain "test".
_RAZORPAY_PLACEHOLDER_KEYS = frozenset({"rzp_test_campus_crush_key"})
_RAZORPAY_PLACEHOLDER_SECRETS = frozenset(
    {"test_razorpay_secret_key_123456789", "test_razorpay_webhook_secret_123456789"}
)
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


#: The only environments that may log at DEBUG, use the outbox or echo SQL.
LOG_RELAXED_ENVIRONMENTS = frozenset({AppEnv.LOCAL, AppEnv.TEST})

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]


def _split_csv(value: object) -> object:
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return value


def _is_private_host(host: str | None) -> bool:
    """True when nothing outside this machine's own network can reach ``host``.

    A container name on a Docker network (``postgres``) carries no dots and
    resolves only inside that network. Anything else has to be a private or
    loopback address literal: a public DNS name is not private however it is
    spelled.
    """
    if not host:
        return False
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return "." not in host
    return address.is_private or address.is_loopback


class Settings(BaseSettings):
    """The API's configuration. Field names map to upper-case environment variables."""

    model_config = SettingsConfigDict(
        env_file=LOCAL_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        frozen=True,
        # A refusal is printed to the container's log before logging exists:
        # it names the variable and says why, never what it was set to (a
        # too-short AUTH_SECRET, a DATABASE_URL with its password).
        hide_input_in_errors=True,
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

    # --- backing services ---------------------------------------------------------------
    # How this process reaches PostgreSQL and Valkey.
    #   "tls"     — across a network, so the connection must be encrypted: a
    #               managed provider (Neon, Upstash, RDS, ElastiCache).
    #   "private" — containers sharing one host's private network, published on
    #               no public interface. Encryption buys nothing between two
    #               processes on the same machine, and terminating it would mean
    #               keeping certificates on the box that already holds the data.
    # "private" is checked rather than trusted: both hosts must be container
    # names or private addresses, so pointing it at a managed provider over the
    # public internet fails at startup.
    backing_services: Literal["tls", "private"] = "tls"

    # --- database ---------------------------------------------------------------------
    database_url: SecretStr
    database_pool_size: int = Field(default=10, ge=1, le=100)
    database_max_overflow: int = Field(default=5, ge=0, le=100)
    database_connect_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    # How long a request waits for a free pooled connection before it is told
    # the server is busy (503 with Retry-After). SQLAlchemy's own default, 30 s,
    # turned a busy minute into requests that hung and then failed (A4).
    database_pool_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    database_echo: bool = False

    # --- redis / valkey ---------------------------------------------------------------
    redis_url: SecretStr
    redis_timeout_seconds: float = Field(default=2.0, gt=0, le=30)

    # --- authentication (Phase 4) -------------------------------------------------------
    # Server-side key for HMAC-ing one-time codes and IP addresses. At least 32 chars.
    auth_secret: SecretStr
    auth_otp_ttl_seconds: int = Field(default=600, ge=60, le=1800)
    auth_otp_max_attempts: int = Field(default=5, ge=1, le=10)
    auth_otp_resend_cooldown_seconds: int = Field(default=30, ge=10, le=300)
    auth_otp_max_sends: int = Field(default=5, ge=1, le=10)
    # Sign-in codes requested per email / per IP address within the window below.
    auth_otp_email_limit: int = Field(default=5, ge=1, le=100)
    auth_otp_ip_limit: int = Field(default=30, ge=1, le=1000)
    auth_verify_ip_limit: int = Field(default=60, ge=1, le=1000)
    auth_rate_window_seconds: int = Field(default=900, ge=60, le=86_400)
    session_ttl_days: int = Field(default=30, ge=1, le=90)
    # However busy a session is, it ends this long after sign-in (a copied
    # cookie used now and then would otherwise never expire).
    session_max_days: int = Field(default=90, ge=1, le=365)
    session_cookie_name: str = Field(default="cc_session", pattern=r"^[A-Za-z0-9_-]{1,32}$")
    session_cookie_secure: bool | None = None
    # "lax" keeps the browser from sending the session on a cross-site request,
    # which is the app's first defence against CSRF (the Origin check in
    # ``require_trusted_origin`` is the second). A deployment that also serves a
    # native shell — the Capacitor app calls the API from its own origin — needs
    # "none", which browsers only honour on a Secure cookie.
    session_cookie_samesite: Literal["lax", "none"] = "lax"
    session_cookie_domain: str | None = None

    # --- email (Phase 4) ----------------------------------------------------------------
    # "outbox" writes each email to EMAIL_OUTBOX_DIR and logs its subject (local
    # development and tests); "ses" sends it. Deployed environments require "ses".
    email_transport: Literal["outbox", "ses"] = "outbox"
    email_from: str = "Campus Crush <no-reply@campuscrush.local>"
    email_outbox_dir: str = ".mail"
    ses_region: str | None = None
    ses_configuration_set: str | None = None

    # --- Google sign-in (Phase 4) ---------------------------------------------------------
    # OAuth client id of the web app. Empty disables "Continue with Google".
    google_client_id: str | None = None

    # --- human verification (Phase 6) ------------------------------------------------------
    # `face_challenge` (the server's own check: random moves, judged here with
    # MediaPipe) everywhere except local development and tests, which may use the
    # explicit `local_dev` stand-in.
    liveness_provider: Literal["face_challenge", "local_dev"] = "local_dev"
    liveness_attempt_limit: int = Field(default=30, ge=1, le=100)
    liveness_attempt_window_seconds: int = Field(default=86_400, ge=60, le=604_800)
    # How alike the live check's photos must be to count as one person (SFace
    # cosine similarity; 0.363 is the model's own line for "same person").
    face_match_min_similarity: float = Field(default=0.363, ge=0.2, le=0.9)
    # How sure the anti-spoofing model must be, on average over the check's
    # photos, that the face is live and not a screen or paper held up to the
    # camera (0 to 1). Real faces score about 0.95; pictures of faces, near 0.
    liveness_min_real_score: float = Field(default=0.3, ge=0.0, le=0.9)

    # --- profiles (Phase 7) --------------------------------------------------------------
    # Keyring for private fields (red flags in the student's own words, onboarding
    # drafts): "id:secret" pairs, comma-separated, the first one active.
    field_encryption_keys: SecretStr

    # --- media (Phase 8) ------------------------------------------------------------------
    # One private bucket. Browsers upload straight to it with a short-lived presigned
    # POST and view photos through short-lived presigned GET URLs.
    media_bucket: str
    media_region: str = "ap-south-1"
    # Only for an S3-compatible store on the developer's machine (RustFS in docker
    # compose). Empty means Amazon S3. Refused in staging and production.
    media_s3_endpoint_url: str | None = None
    # Only with MEDIA_S3_ENDPOINT_URL. Deployed environments use the task role.
    media_access_key_id: str | None = None
    media_secret_access_key: SecretStr | None = None
    media_max_upload_bytes: int = Field(default=25 * MEBIBYTE, ge=MEBIBYTE, le=50 * MEBIBYTE)
    media_upload_url_ttl_seconds: int = Field(default=600, ge=60, le=3600)
    media_view_url_ttl_seconds: int = Field(default=3600, ge=300, le=43_200)
    media_upload_daily_limit: int = Field(default=60, ge=1, le=1000)
    # Video on Campus posts. Off by default, and deliberately so: it needs
    # ffmpeg on the machine, and transcoding will take every core it is given.
    # On one small server those are the API's cores, so turn this on only with
    # the media worker in its own process (``MEDIA_WORKER=external``) — and
    # knowing that video is the one thing here that costs real money to serve.
    # The worker refuses to start with this on and no ffmpeg (``video.available``).
    media_video_enabled: bool = False
    # `aws_rekognition` (DetectModerationLabels) everywhere except local development
    # and tests, which may use the explicit `local_dev` stand-in that approves all.
    media_moderation_provider: Literal["aws_rekognition", "local_dev"] = "local_dev"
    media_moderation_region: str | None = None
    media_moderation_min_confidence: float = Field(default=80.0, ge=50.0, le=100.0)
    # `embedded`: the API process also runs the processing worker. `external`: a
    # separate `python -m app.worker` service does (the API only queues jobs).
    media_worker: Literal["embedded", "external"] = "embedded"
    # The same for delivering outbox events (matches, ended Duos, restrictions) to
    # their consumers. `external`: `python -m app.worker` delivers them.
    outbox_worker: Literal["embedded", "external"] = "embedded"

    # --- payments (Phase 19, Razorpay) ----------------------------------------------------
    # Our own payment page, where students pay in their phone's browser
    # (``payments.handoff``). Deployed it is its own host, e.g.
    # https://pay.campuscrush.cc/: the app opens any host but its own in the
    # browser, and Razorpay must never load inside the app. Unset locally, it
    # is the web app's own /pay.html.
    payment_page_url: str | None = None
    razorpay_key_id: str = "rzp_test_campus_crush_key"
    razorpay_key_secret: SecretStr = SecretStr("test_razorpay_secret_key_123456789")
    razorpay_webhook_secret: SecretStr = SecretStr("test_razorpay_webhook_secret_123456789")
    razorpay_simulate_local: bool = True
    # While a deployed server runs on Razorpay *test* keys (staging), only these
    # accounts may check out. Anyone else could "pay" with Razorpay's public test
    # cards and be given a plan for nothing. Comma-separated addresses, or whole
    # domains written as "@mitsgwl.ac.in"; live keys (production) open checkout
    # to everyone and ignore this.
    payment_testers: Annotated[list[str], NoDecode] = Field(default_factory=list)
    # Who reads the text on a college ID or library card: `aws_rekognition`
    # (DetectText, in MEDIA_MODERATION_REGION) everywhere except local
    # development, where `local_dev` answers as if every card were valid for
    # the address being checked (refused outside local and test). Unset, it
    # follows MEDIA_MODERATION_PROVIDER: wherever photos are checked by Amazon,
    # cards are read by Amazon too.
    id_card_reader: Literal["aws_rekognition", "local_dev"] | None = None

    # --- music (Epidemic Sound local prototype) -------------------------------------------
    # Server-only API key; never exposed to browser responses, logs, or frontend bundles.
    epidemic_sound_api_key: SecretStr | None = None

    # --- Campus post music engine ---------------------------------------------------------
    # This key is sent only by the API to the separate Music Engine service.
    music_engine_url: str | None = "http://127.0.0.1:8001"
    music_engine_key: SecretStr | None = None

    @field_validator("payment_testers", mode="before")
    @classmethod
    def _parse_testers(cls, value: object) -> object:
        split = _split_csv(value)
        return [str(email).lower() for email in split] if isinstance(split, list) else split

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

    @field_validator("field_encryption_keys")
    @classmethod
    def _validate_field_keys(cls, value: SecretStr) -> SecretStr:
        parse_keyring(value.get_secret_value())
        return value

    @field_validator("auth_secret")
    @classmethod
    def _validate_auth_secret(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value()) < 32:
            raise ValueError("AUTH_SECRET must be at least 32 characters")
        return value

    @field_validator(
        "google_client_id",
        "session_cookie_domain",
        "ses_region",
        "media_s3_endpoint_url",
        "media_access_key_id",
        "media_secret_access_key",
        "media_moderation_region",
        "music_engine_url",
        "music_engine_key",
        mode="before",
    )
    @classmethod
    def _empty_as_none(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("music_engine_url")
    @classmethod
    def _validate_music_engine_url(cls, value: str | None) -> str | None:
        if value is not None and (
            not value.startswith(("http://", "https://")) or value.endswith("/")
        ):
            raise ValueError("MUSIC_ENGINE_URL must be scheme://host[:port]")
        return value

    @model_validator(mode="after")
    def _validate_liveness(self) -> Self:
        if self.liveness_provider == "local_dev" and self.app_env not in (
            AppEnv.LOCAL,
            AppEnv.TEST,
        ):
            raise ValueError(
                f"LIVENESS_PROVIDER=local_dev is only for local and test, not {self.app_env}"
            )
        return self

    @field_validator("media_bucket")
    @classmethod
    def _validate_bucket(cls, value: str) -> str:
        if not _BUCKET.match(value) or ".." in value:
            raise ValueError("MEDIA_BUCKET must be a valid S3 bucket name")
        return value

    @field_validator("media_s3_endpoint_url")
    @classmethod
    def _validate_endpoint(cls, value: str | None) -> str | None:
        if value is not None and (
            not value.startswith(("http://", "https://")) or value.endswith("/")
        ):
            raise ValueError("MEDIA_S3_ENDPOINT_URL must be scheme://host[:port]")
        return value

    @model_validator(mode="after")
    def _validate_media(self) -> Self:
        local = self.app_env in (AppEnv.LOCAL, AppEnv.TEST)
        keys = (self.media_access_key_id is None, self.media_secret_access_key is None)
        if keys[0] != keys[1]:
            raise ValueError(
                "MEDIA_ACCESS_KEY_ID and MEDIA_SECRET_ACCESS_KEY go together (or neither)"
            )
        if self.media_access_key_id is not None and self.media_s3_endpoint_url is None:
            raise ValueError(
                "MEDIA_ACCESS_KEY_ID needs MEDIA_S3_ENDPOINT_URL; "
                "Amazon S3 is reached with the task role"
            )
        if self.media_moderation_provider == "local_dev":
            if not local:
                raise ValueError(
                    "MEDIA_MODERATION_PROVIDER=local_dev is only for local and test, "
                    f"not {self.app_env}"
                )
        elif not self.media_moderation_region:
            raise ValueError(
                "MEDIA_MODERATION_PROVIDER=aws_rekognition requires MEDIA_MODERATION_REGION"
            )
        return self

    @model_validator(mode="after")
    def _validate_id_check(self) -> Self:
        if self.effective_id_card_reader == "local_dev":
            if self.app_env not in (AppEnv.LOCAL, AppEnv.TEST):
                raise ValueError(
                    f"ID_CARD_READER=local_dev is only for local and test, not {self.app_env}"
                )
        elif not self.media_moderation_region:
            raise ValueError("ID_CARD_READER=aws_rekognition requires MEDIA_MODERATION_REGION")
        return self

    @model_validator(mode="after")
    def _validate_session_cookie(self) -> Self:
        # Browsers drop a SameSite=none cookie that isn't Secure, so the session
        # would vanish with nothing in the logs to say why. localhost is exempt:
        # browsers treat it as a trustworthy origin, which is what makes local
        # development of the native shell possible at all.
        if (
            self.session_cookie_samesite == "none"
            and not self.effective_session_cookie_secure
            and self.app_env is not AppEnv.LOCAL
        ):
            raise ValueError(
                "SESSION_COOKIE_SAMESITE=none needs a secure cookie; browsers reject it otherwise"
            )
        return self

    @model_validator(mode="after")
    def _validate_for_environment(self) -> Self:
        # Settings that write data into logs or files are allowed only where
        # the data is the developer's own (local) or the automated suite's
        # (test). Every other environment, whatever its name, is refused.
        if self.app_env not in LOG_RELAXED_ENVIRONMENTS:
            # At DEBUG, libraries write what they send and receive: botocore an
            # email's text and temporary AWS credentials, Pillow a photo's EXIF.
            if self.log_level == "DEBUG":
                raise ValueError(f"{self.app_env} requires LOG_LEVEL=INFO or quieter, not DEBUG")
            # The outbox writes every email, sign-in code included, to a file.
            if self.email_transport == "outbox":
                raise ValueError(f"{self.app_env} requires EMAIL_TRANSPORT=ses")
            # SQLAlchemy's echo prints each statement from its own handler,
            # around the log policy.
            if self.database_echo:
                raise ValueError("DATABASE_ECHO must be off outside local and test")
        if self.app_env.is_deployed:
            insecure = [o for o in self.cors_allowed_origins if not o.startswith("https://")]
            if insecure:
                raise ValueError(f"{self.app_env} requires https CORS origins, got {insecure}")
            if self.backing_services == "private":
                # The guarantee is topological, so it is verified: a host that
                # anything off this machine can resolve has to use TLS.
                for name, url in (
                    ("DATABASE_URL", self.database_url),
                    ("REDIS_URL", self.redis_url),
                ):
                    host = urlsplit(url.get_secret_value()).hostname
                    if not _is_private_host(host):
                        raise ValueError(
                            f"BACKING_SERVICES=private but {name} points at {host!r}, which is "
                            "reachable from outside this host; use BACKING_SERVICES=tls"
                        )
            else:
                if not self.redis_url.get_secret_value().startswith("rediss://"):
                    raise ValueError(f"{self.app_env} requires TLS to Redis (rediss://)")
                query = urlsplit(self.database_url.get_secret_value()).query
                if "ssl=require" not in query and "ssl=verify-full" not in query:
                    raise ValueError(
                        f"{self.app_env} requires TLS to PostgreSQL "
                        "(add ?ssl=require or ?ssl=verify-full to DATABASE_URL)"
                    )
            secret = self.auth_secret.get_secret_value().lower()
            if len(secret) < 48 or any(m in secret for m in ("local", "change-me", "test")):
                raise ValueError(
                    f"{self.app_env} requires a generated AUTH_SECRET (48+ random characters)"
                )
            if self.email_transport != "ses" or not self.ses_region:
                raise ValueError(f"{self.app_env} requires EMAIL_TRANSPORT=ses and SES_REGION")
            if self.session_cookie_secure is False:
                raise ValueError(f"{self.app_env} requires secure session cookies")
            # An S3-compatible store (Cloudflare R2) is allowed, but only over
            # TLS and with its own credentials: off AWS there is no instance
            # role to fall back on, and a bucket nobody can sign for is worse
            # than one that refuses to start.
            if self.media_s3_endpoint_url is not None:
                if not self.media_s3_endpoint_url.startswith("https://"):
                    raise ValueError(f"{self.app_env} requires https for MEDIA_S3_ENDPOINT_URL")
                if self.media_access_key_id is None:
                    raise ValueError(
                        f"{self.app_env} needs MEDIA_ACCESS_KEY_ID and MEDIA_SECRET_ACCESS_KEY "
                        "for an S3-compatible MEDIA_S3_ENDPOINT_URL"
                    )
            if "local" in self.media_bucket:
                raise ValueError(f"{self.app_env} requires its own MEDIA_BUCKET")
            for entry in self.field_encryption_keys.get_secret_value().split(","):
                secret = entry.partition(":")[2].strip().lower()
                if len(secret) < 43 or any(m in secret for m in ("local", "change-me", "test")):
                    raise ValueError(
                        f"{self.app_env} requires generated FIELD_ENCRYPTION_KEYS secrets "
                        "(43+ random characters each)"
                    )
            # Payments ship with placeholders so local development needs no
            # Razorpay account. A deployed environment on them would verify
            # payments and webhooks against secrets Razorpay never signs with.
            if self.razorpay_key_id in _RAZORPAY_PLACEHOLDER_KEYS:
                raise ValueError(f"{self.app_env} requires your own RAZORPAY_KEY_ID")
            # Simulated payments never reach Razorpay: checkout invents the order
            # and verification skips the signature. That is how local development
            # works without an account (hence the default), and on a deployed
            # server it would let anyone grant themselves a plan.
            if self.razorpay_simulate_local:
                raise ValueError(f"{self.app_env} requires RAZORPAY_SIMULATE_LOCAL=false")
            # Staging is the dress rehearsal on real phones, so it takes a real
            # Razorpay *test* key — Checkout works and no money moves. Production
            # takes money, so only a live key will do: on a test key every
            # student would "pay" and be granted a plan for nothing.
            if self.app_env is AppEnv.PRODUCTION and not self.razorpay_key_id.startswith(
                "rzp_live_"
            ):
                raise ValueError(
                    "production requires a live RAZORPAY_KEY_ID (rzp_live_…); "
                    "run APP_ENV=staging to deploy on test keys"
                )
            page = urlsplit(self.payment_page_url or "")
            if page.scheme != "https" or not page.hostname or page.username or page.query:
                raise ValueError(f"{self.app_env} requires PAYMENT_PAGE_URL (https://pay.<site>/)")
            if any(
                urlsplit(origin).hostname == page.hostname for origin in self.cors_allowed_origins
            ):
                # On the app's own host the page would open inside the app,
                # which is exactly where Razorpay must not run.
                raise ValueError("PAYMENT_PAGE_URL must be on its own host, not the app's")
            for name, holder in (
                ("RAZORPAY_KEY_SECRET", self.razorpay_key_secret),
                ("RAZORPAY_WEBHOOK_SECRET", self.razorpay_webhook_secret),
            ):
                secret = holder.get_secret_value()
                if (
                    len(secret) < 20
                    or secret in _RAZORPAY_PLACEHOLDER_SECRETS
                    or "change-me" in secret.lower()
                ):
                    raise ValueError(f"{self.app_env} requires a generated {name}")
        return self

    @property
    def effective_payment_page_url(self) -> str:
        """Where the payment page is, ending in the page itself (no fragment)."""
        if self.payment_page_url:
            return self.payment_page_url
        app_origin = self.cors_allowed_origins[0] if self.cors_allowed_origins else ""
        return f"{app_origin.rstrip('/')}/pay.html"

    @property
    def payment_page_origin(self) -> str:
        """The payment page's origin, the only one its requests may come from."""
        page = urlsplit(self.effective_payment_page_url)
        return f"{page.scheme}://{page.netloc}"

    @property
    def field_keyring(self) -> list[tuple[str, bytes]]:
        return parse_keyring(self.field_encryption_keys.get_secret_value())

    def checkout_open_to(self, email: str) -> bool:
        """Whether `email` may start a payment: everyone on live keys or locally,
        only ``payment_testers`` on a deployed server's test keys.

        An entry beginning with ``@`` is a whole domain — ``@mitsgwl.ac.in``
        means every student who can sign in at all, which during a closed pilot
        is the pilot. It saves typing sixty addresses and re-editing the file
        each time somebody joins, and it costs nothing once the keys are live,
        because the list stops being read at all.
        """
        if self.app_env in (AppEnv.LOCAL, AppEnv.TEST) or self.razorpay_key_id.startswith(
            "rzp_live_"
        ):
            return True
        address = email.strip().lower()
        if address in self.payment_testers:
            return True
        _, at, domain = address.rpartition("@")
        return bool(at) and f"@{domain}" in self.payment_testers

    @property
    def effective_session_cookie_secure(self) -> bool:
        if self.session_cookie_secure is not None:
            return self.session_cookie_secure
        return self.app_env.is_deployed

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
            "email_transport": self.email_transport,
            "google_sign_in": self.google_client_id is not None,
            "liveness_provider": self.liveness_provider,
            "media_bucket": self.media_bucket,
            "media_store": "s3-compatible" if self.media_s3_endpoint_url else "amazon-s3",
            "media_moderation_provider": self.media_moderation_provider,
            "id_card_reader": self.effective_id_card_reader,
            "media_worker": self.media_worker,
            "outbox_worker": self.outbox_worker,
            "epidemic_sound_configured": self.epidemic_sound_api_key is not None,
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
    def effective_id_card_reader(self) -> Literal["aws_rekognition", "local_dev"]:
        if self.id_card_reader is not None:
            return self.id_card_reader
        return self.media_moderation_provider

    @property
    def is_production(self) -> bool:
        return self.app_env is AppEnv.PRODUCTION


def load_settings() -> Settings:
    """Reads the configuration from the environment. Raises on invalid configuration."""
    return Settings()
