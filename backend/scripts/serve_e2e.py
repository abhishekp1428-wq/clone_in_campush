"""Runs the API for the browser end-to-end tests (started by Playwright).

Uses its own database (``campus_crush_e2e``) and Redis logical database 14, so
browser tests never touch development data. Before serving it migrates the
database to head and clears the rate-limit counters in its Redis database.

    DATABASE_URL=... REDIS_URL=.../14 python scripts/serve_e2e.py --port 8010
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import redis
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import load_settings  # noqa: E402

E2E_DATABASE = "campus_crush_e2e"
E2E_REDIS_DB = "/14"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8010)
    args = parser.parse_args()

    settings = load_settings()
    database_url = settings.database_url.get_secret_value()
    redis_url = settings.redis_url.get_secret_value()
    # Guard rails: this script clears state, so it only runs against the E2E stores.
    if not database_url.rsplit("?", 1)[0].endswith(f"/{E2E_DATABASE}"):
        sys.exit(f"refusing to run: DATABASE_URL must point at {E2E_DATABASE}")
    if not redis_url.endswith(E2E_REDIS_DB):
        sys.exit(f"refusing to run: REDIS_URL must use Redis database {E2E_REDIS_DB[1:]}")

    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, check=True)
    client = redis.Redis.from_url(redis_url)
    try:
        client.flushdb()
    finally:
        client.close()

    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host="127.0.0.1",
        port=args.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
