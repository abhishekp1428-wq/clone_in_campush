"""Migrations run in every API container as it starts, so what they print is
in that container's log: outside local and test it follows the log policy."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from tests.conftest import (
    TEST_AUTH_SECRET,
    TEST_DATABASE_URL,
    TEST_FIELD_KEYS,
    TEST_LIVENESS_ROLE_ARN,
    TEST_REDIS_URL,
)

BACKEND = Path(__file__).resolve().parents[2]
WHO = "hiddenval_migrator"


def test_a_failing_migration_logs_its_type_not_its_message() -> None:
    """A refused login quotes the database user (``password authentication
    failed for user "…"``); a failing data migration quotes the row."""
    url = TEST_DATABASE_URL.replace("campus_crush:", f"{WHO}:", 1)
    assert WHO in url
    env = {
        **{k: v for k, v in os.environ.items() if not k.upper().startswith(("APP_", "MEDIA_"))},
        "APP_ENV": "development",
        "LOG_FORMAT": "json",
        "DATABASE_URL": url,
        "REDIS_URL": TEST_REDIS_URL,
        "AUTH_SECRET": TEST_AUTH_SECRET,
        "FIELD_ENCRYPTION_KEYS": TEST_FIELD_KEYS,
        "MEDIA_BUCKET": "campus-crush-media-test",
        "LIVENESS_PROVIDER": "aws_rekognition",
        "LIVENESS_REGION": "ap-south-1",
        "LIVENESS_CLIENT_ROLE_ARN": TEST_LIVENESS_ROLE_ARN,
        "MEDIA_MODERATION_PROVIDER": "aws_rekognition",
        "MEDIA_MODERATION_REGION": "ap-south-1",
        "EMAIL_TRANSPORT": "ses",
        "SES_REGION": "ap-south-1",
    }
    ran = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    printed = ran.stdout + ran.stderr
    assert ran.returncode != 0, printed
    assert WHO not in printed, printed
    crashes = []
    for raw in printed.splitlines():
        try:
            line = json.loads(raw)
        except ValueError:
            continue
        if isinstance(line, dict) and line.get("event") == "uncaught_exception":
            crashes.append(line)
    assert crashes, printed
    assert crashes[-1]["service"].endswith("-migrations")
    assert crashes[-1]["error_type"]
