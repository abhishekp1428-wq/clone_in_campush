"""Runs the API for the browser end-to-end tests (started by Playwright).

Uses its own database (``campus_crush_e2e``), Redis logical database 14,
photo bucket (``campus-crush-media-e2e`` in the docker compose store) and
email outbox folder (``backend/.e2e-mail``, emptied at each start), so
browser tests never touch development data. Before serving it migrates the
database to head, removes every account left from earlier runs (each run starts
with nobody signed up), clears the rate-limit counters in its Redis database,
creates the bucket with its CORS and lifecycle rules, and adds a campus for each
spec whose students must see only each other (``e2e-discover.ac.in`` for the
Discover spec, ``e2e-likes.ac.in`` for the likes spec, ``e2e-journey.ac.in``
for the cross-phase journey).

    DATABASE_URL=... REDIS_URL=.../14 python scripts/serve_e2e.py --port 8010
"""

from __future__ import annotations

import argparse
import asyncio
import os
import re
import shutil
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

import redis
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import text  # noqa: E402

from app.core.config import Settings, load_settings  # noqa: E402
from app.db.database import Database  # noqa: E402
from app.infra.storage import ObjectStorage  # noqa: E402
from app.modules.colleges import admin  # noqa: E402

E2E_DATABASE = "campus_crush_e2e"
E2E_REDIS_DB = "/14"
E2E_BUCKET = "campus-crush-media-e2e"
E2E_OUTBOX = ".e2e-mail"
# A second lane, so two worktrees can run browser tests at once without one
# emptying the other's Redis database or removing its accounts mid-run.
LANE_NAME = re.compile(r"[a-z0-9]{1,8}")
# Never a lane's: 0 is development's, 14 the default lane's, 15 pytest's.
LANE_REDIS_DBS = range(1, 14)
SPEC_CAMPUSES = (
    ("e2e-discover", "E2E Discover College", "e2e-discover.ac.in"),
    ("e2e-likes", "E2E Likes College", "e2e-likes.ac.in"),
    ("e2e-journey", "E2E Journey College", "e2e-journey.ac.in"),
    ("e2e-duos", "E2E Duos College", "e2e-duos.ac.in"),
    ("e2e-realtime", "E2E Realtime College", "e2e-realtime.ac.in"),
    ("e2e-chat", "E2E Chat College", "e2e-chat.ac.in"),
    ("e2e-activities", "E2E Activities College", "e2e-activities.ac.in"),
    ("e2e-rooms", "E2E Rooms College", "e2e-rooms.ac.in"),
    ("e2e-campus", "E2E Campus College", "e2e-campus.ac.in"),
    ("e2e-setmeup", "E2E Set Me Up College", "e2e-setmeup.ac.in"),
    ("e2e-payments", "E2E Payments College", "e2e-payments.ac.in"),
)


def e2e_stores(env: Mapping[str, str]) -> tuple[str, str, str]:
    """The database, Redis database (as the URL's ``/n``) and bucket this run must use.

    Without ``E2E_LANE`` they are the default lane's. With it, each is the lane's own
    (``campus_crush_e2e_<lane>``, ``E2E_LANE_REDIS_DB``, ``campus-crush-media-e2e-<lane>``),
    and anything that could be another lane's or development's is refused.
    """
    lane = env.get("E2E_LANE")
    if lane is None:
        return E2E_DATABASE, E2E_REDIS_DB, E2E_BUCKET
    if not LANE_NAME.fullmatch(lane):
        sys.exit("refusing to run: E2E_LANE must be 1 to 8 lowercase letters or digits")
    raw = env.get("E2E_LANE_REDIS_DB", "")
    if not raw.isdigit() or int(raw) not in LANE_REDIS_DBS:
        sys.exit("refusing to run: E2E_LANE_REDIS_DB must be a Redis database from 1 to 13")
    return f"{E2E_DATABASE}_{lane}", f"/{int(raw)}", f"{E2E_BUCKET}-{lane}"


async def reset_accounts(settings: Settings) -> None:
    """Every account (and all it owns, by cascade) from earlier runs; colleges stay."""
    database = Database(settings)
    try:
        async with database.session() as db:
            await db.execute(text("TRUNCATE users, audit_logs CASCADE"))
            await db.commit()
            for slug, name, domain in SPEC_CAMPUSES:
                try:
                    await admin.add_college(db, slug=slug, name=name, city="Gwalior")
                    await admin.add_domain(db, slug=slug, domain=domain, allow_google_sign_in=False)
                except admin.CollegeAdminError:
                    await db.rollback()  # there from an earlier run
    finally:
        await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8010)
    args = parser.parse_args()

    settings = load_settings()
    database_url = settings.database_url.get_secret_value()
    redis_url = settings.redis_url.get_secret_value()
    # Guard rails: this script clears state, so it only runs against the E2E stores
    # (the default lane's, or E2E_LANE's own).
    e2e_database, e2e_redis_db, e2e_bucket = e2e_stores(os.environ)
    if not database_url.rsplit("?", 1)[0].endswith(f"/{e2e_database}"):
        sys.exit(f"refusing to run: DATABASE_URL must point at {e2e_database}")
    if not redis_url.endswith(e2e_redis_db):
        sys.exit(f"refusing to run: REDIS_URL must use Redis database {e2e_redis_db[1:]}")
    if settings.media_bucket != e2e_bucket or not settings.media_s3_endpoint_url:
        sys.exit(f"refusing to run: MEDIA_BUCKET must be {e2e_bucket} in the local store")
    outbox = Path(settings.email_outbox_dir)
    if settings.email_transport != "outbox" or outbox.name != E2E_OUTBOX:
        sys.exit(f"refusing to run: email must go to the outbox, in a folder named {E2E_OUTBOX}")

    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, check=True)
    client = redis.Redis.from_url(redis_url)
    try:
        client.flushdb()
    finally:
        client.close()
    asyncio.run(ObjectStorage(settings).configure_local_bucket(settings.cors_allowed_origins))
    asyncio.run(reset_accounts(settings))
    # Each run starts with an empty outbox, as it starts with nobody signed up.
    shutil.rmtree(outbox, ignore_errors=True)

    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host="127.0.0.1",
        port=args.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
