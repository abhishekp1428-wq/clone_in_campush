"""Boots the real API process with Uvicorn, probes it, then stops it gracefully.

Proves: the server starts from environment configuration, health and readiness
answer, OpenAPI is served, and a stop signal runs the shutdown hooks
("shutdown_complete" in the log) instead of killing the process.

    .venv\\Scripts\\python scripts\\smoke_boot.py
"""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PORT = int(os.environ.get("SMOKE_PORT", "8011"))
BASE = f"http://127.0.0.1:{PORT}"


def _get(path: str) -> tuple[int, dict[str, object]]:
    try:
        with urllib.request.urlopen(BASE + path, timeout=5) as response:  # noqa: S310
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read())


def main() -> int:
    env = {
        **os.environ,
        "APP_ENV": "local",
        "LOG_FORMAT": "json",
        "DATABASE_URL": os.environ.get(
            "SMOKE_DATABASE_URL",
            "postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush",
        ),
        "REDIS_URL": os.environ.get("SMOKE_REDIS_URL", "redis://localhost:6379/0"),
        "AUTH_SECRET": "smoke-test-only-auth-secret-0123456789",
        "FIELD_ENCRYPTION_KEYS": "s1:smoke-test-only-field-encryption-key-000000",
        # The docker compose store; the embedded photo worker starts and must stop cleanly.
        "MEDIA_BUCKET": "campus-crush-media-local",
        "MEDIA_S3_ENDPOINT_URL": os.environ.get("SMOKE_S3_ENDPOINT", "http://127.0.0.1:9000"),
        "MEDIA_ACCESS_KEY_ID": "campus-crush-local",
        "MEDIA_SECRET_ACCESS_KEY": "campus-crush-local-only",
        "MEDIA_MODERATION_PROVIDER": "local_dev",
        "MEDIA_WORKER": "embedded",
        "CORS_ALLOWED_ORIGINS": "http://localhost:5173",
    }
    flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) if sys.platform == "win32" else 0
    process = subprocess.Popen(  # noqa: S603
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:create_app",
            "--factory",
            "--port",
            str(PORT),
            "--timeout-graceful-shutdown",
            "5",
        ],
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        creationflags=flags,
    )
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            try:
                status, body = _get("/health/live")
                if status == 200:
                    break
            except OSError:
                time.sleep(0.3)
        else:
            print("FAIL: server did not start")
            return 1
        ready_status, ready = _get("/health/ready")
        spec_status, spec = _get("/openapi.json")
        print(f"live: {status} {body}")
        print(f"ready: {ready_status} {ready}")
        paths = spec.get("paths")
        print(f"openapi: {spec_status} paths={len(paths) if isinstance(paths, dict) else 0}")
    finally:
        if sys.platform == "win32":
            process.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            process.send_signal(signal.SIGTERM)
        output, _ = process.communicate(timeout=30)

    log = output.decode("utf-8", "replace")
    events = [
        json.loads(line)["event"]
        for line in log.splitlines()
        if line.startswith("{") and '"event"' in line
    ]
    print(f"exit code: {process.returncode}")
    print("events:", ", ".join(dict.fromkeys(events)))
    ok = ready_status == 200 and spec_status == 200 and "shutdown_complete" in events
    print("SMOKE", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
