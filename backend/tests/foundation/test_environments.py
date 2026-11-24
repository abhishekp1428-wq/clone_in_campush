"""Environment handling: files, templates, git hygiene, and secrets in logs."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings, load_settings
from tests.conftest import (
    TEST_AUTH_SECRET,
    TEST_DATABASE_URL,
    TEST_FIELD_KEYS,
    TEST_LIVENESS_ROLE_ARN,
    TEST_REDIS_URL,
    make_settings,
    running_app,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = REPO_ROOT / "backend"

# Values in templates may only be these local-only placeholders, or empty.
_ALLOWED_CREDENTIAL_MARKERS = ("local_only", "local-only", "change-me")
_SECRET_KEY_NAMES = re.compile(r"(URL|SECRET|PASSWORD|TOKEN|KEY|PEPPER)$")
_REAL_SECRET_PATTERNS = [
    re.compile(r"AKIA[0-9A-Z]{16}"),  # AWS access key id
    re.compile(r"rzp_(live|test)_[A-Za-z0-9]{8,}"),  # Razorpay keys
    re.compile(r"AIza[0-9A-Za-z_-]{30,}"),  # Google API keys
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"GOCSPX-[A-Za-z0-9_-]{10,}"),  # Google OAuth client secret
]


def _template_entries(path: Path) -> dict[str, str]:
    entries: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        entries[key.strip()] = value.strip()
    return entries


_REQUIRED = (
    f"DATABASE_URL={TEST_DATABASE_URL}\n"
    f"REDIS_URL={TEST_REDIS_URL}\n"
    f"AUTH_SECRET={TEST_AUTH_SECRET}\n"
    f"FIELD_ENCRYPTION_KEYS={TEST_FIELD_KEYS}\n"
    "MEDIA_BUCKET=campus-crush-media-test\n"
    # `development` (used below) is an AWS environment: real liveness and moderation only.
    "LIVENESS_PROVIDER=aws_rekognition\n"
    "LIVENESS_REGION=ap-south-1\n"
    f"LIVENESS_CLIENT_ROLE_ARN={TEST_LIVENESS_ROLE_ARN}\n"
    "MEDIA_MODERATION_PROVIDER=aws_rekognition\n"
    "MEDIA_MODERATION_REGION=ap-south-1\n"
    # ...and, like every environment but local and test, it sends real email.
    "EMAIL_TRANSPORT=ses\n"
    "SES_REGION=ap-south-1\n"
)


def test_env_file_is_read(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(f"APP_ENV=development\n{_REQUIRED}LOG_LEVEL=WARNING\n", encoding="utf-8")
    settings = Settings(_env_file=env_file)
    assert settings.app_env.value == "development"
    assert settings.log_level == "WARNING"


def test_development_refuses_debug_from_the_env_file(tmp_path: Path) -> None:
    """Only local and test may log at DEBUG (libraries print bodies there)."""
    env_file = tmp_path / ".env"
    env_file.write_text(f"APP_ENV=development\n{_REQUIRED}LOG_LEVEL=DEBUG\n", encoding="utf-8")
    with pytest.raises(ValidationError, match="LOG_LEVEL"):
        Settings(_env_file=env_file)


def test_environment_variables_override_the_env_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(f"APP_ENV=local\n{_REQUIRED}", encoding="utf-8")
    monkeypatch.setenv("APP_ENV", "development")
    assert Settings(_env_file=env_file).app_env.value == "development"


def test_load_settings_reads_the_process_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setenv("REDIS_URL", TEST_REDIS_URL)
    monkeypatch.setenv("AUTH_SECRET", TEST_AUTH_SECRET)
    monkeypatch.setenv("FIELD_ENCRYPTION_KEYS", TEST_FIELD_KEYS)
    monkeypatch.setenv("MEDIA_BUCKET", "campus-crush-media-test")
    monkeypatch.setenv("LOG_LEVEL", "WARNING")
    settings = load_settings()
    assert settings.app_env.value == "test"
    assert settings.log_level == "WARNING"


@pytest.mark.parametrize(
    "template",
    ["backend/.env.example", "frontend/.env.example", "deploy/.env.example"],
)
def test_env_templates_contain_no_secrets(template: str) -> None:
    path = REPO_ROOT / template
    text = path.read_text(encoding="utf-8")
    for pattern in _REAL_SECRET_PATTERNS:
        assert not pattern.search(text), f"{template} contains something that looks like a secret"
    for key, value in _template_entries(path).items():
        if not _SECRET_KEY_NAMES.search(key) or not value:
            continue
        if "://" in value and "@" not in value:
            continue  # a URL without credentials (e.g. redis://localhost:6379/0)
        assert any(marker in value for marker in _ALLOWED_CREDENTIAL_MARKERS), (
            f"{template}: {key} must be empty or a documented local-only placeholder"
        )


def test_backend_env_template_documents_every_setting() -> None:
    documented = set(_template_entries(BACKEND_ROOT / ".env.example"))
    commented = {
        match.group(1)
        for match in re.finditer(
            r"^#\s*([A-Z_]+)=", (BACKEND_ROOT / ".env.example").read_text("utf-8"), re.M
        )
    }
    for name in Settings.model_fields:
        assert name.upper() in documented | commented or name in {"app_name", "app_version"}, (
            f"{name.upper()} is missing from backend/.env.example"
        )


@pytest.mark.parametrize(
    ("path", "ignored"),
    [
        ("backend/.env", True),
        ("backend/.env.production", True),
        # The self-hosted deployment's real configuration: database password,
        # auth secret, field-encryption keys, Razorpay and R2 credentials.
        ("deploy/.env", True),
        ("frontend/.env", True),
        ("frontend/.env.local", True),
        ("backend/.env.example", False),
        ("frontend/.env.example", False),
    ],
)
def test_git_ignores_local_secret_files(path: str, ignored: bool) -> None:
    result = subprocess.run(  # noqa: S603
        ["git", "check-ignore", "-q", path],  # noqa: S607
        cwd=REPO_ROOT,
        check=False,
    )
    assert (result.returncode == 0) is ignored, path


async def test_startup_log_contains_no_secrets(capsys: pytest.CaptureFixture[str]) -> None:
    settings = make_settings(log_level="INFO", log_format="json")
    async with running_app(settings) as (_app, client):
        await client.get("/health/live")
    output = capsys.readouterr().out
    startup = [json.loads(line) for line in output.splitlines() if '"event": "startup"' in line]
    assert startup, "startup line missing"
    assert startup[0]["database_host"] == "localhost"
    assert "campus_crush_local_only" not in output
    assert "postgresql+asyncpg://" not in output
