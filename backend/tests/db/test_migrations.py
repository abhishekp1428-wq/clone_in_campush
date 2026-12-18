"""The schema is created only by migrations, and migrations match the models."""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import time

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import AuthHarness
from tests.conftest import TEST_AUTH_SECRET, TEST_DATABASE_URL, TEST_FIELD_KEYS, TEST_REDIS_URL
from tests.dbutil import BACKEND_ROOT, run_alembic
from tests.duos.conftest import matched_pair

pytestmark = pytest.mark.integration


async def test_duo_music_source_migration_backfills_sample_identity(
    auth: AuthHarness, migrated_database: str, db_engine: AsyncEngine
) -> None:
    pair = await matched_pair(auth)
    created = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-chai-2am"}
    )
    assert created.status_code == 201, created.text
    reaction = await auth.client.put(
        f"/v1/duos/{pair.duo_id}/music/reactions/trk-chai-2am", json={"emoji": "♥"}
    )
    assert reaction.status_code == 200, reaction.text

    await auth.db.close()
    await run_alembic(migrated_database, "downgrade", "b6e2f9a14c73")
    try:
        await run_alembic(migrated_database, "upgrade", "head")
        async with db_engine.connect() as connection:
            queue_identity = (
                await connection.execute(
                    text(
                        "SELECT source, source_track_id FROM duo_queue_items "
                        "WHERE match_id = :match AND track_id = 'trk-chai-2am'"
                    ),
                    {"match": pair.duo_id},
                )
            ).one()
            reaction_identity = (
                await connection.execute(
                    text(
                        "SELECT source, source_track_id FROM duo_track_reactions "
                        "WHERE match_id = :match AND track_id = 'trk-chai-2am'"
                    ),
                    {"match": pair.duo_id},
                )
            ).one()
        assert tuple(queue_identity) == ("sample", "trk-chai-2am")
        assert tuple(reaction_identity) == ("sample", "trk-chai-2am")
    finally:
        await run_alembic(migrated_database, "upgrade", "head")


async def test_migrations_match_models(migrated_database: str) -> None:
    # Raises if autogenerate would produce any operation (models and migrations differ).
    await run_alembic(migrated_database, "check")


async def test_schema_round_trip(migrated_database: str, db_engine: AsyncEngine) -> None:
    await run_alembic(migrated_database, "downgrade", "base")
    async with db_engine.connect() as connection:
        left = await connection.scalar(
            text(
                "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'private') "
                "AND tablename <> 'alembic_version'"
            )
        )
        private_schema = await connection.scalar(
            text("SELECT count(*) FROM pg_namespace WHERE nspname = 'private'")
        )
    assert left == 0
    assert private_schema == 0
    await run_alembic(migrated_database, "upgrade", "head")
    async with db_engine.connect() as connection:
        public_tables = await connection.scalar(
            text(
                "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' "
                "AND tablename <> 'alembic_version'"
            )
        )
        private_tables = await connection.scalar(
            text("SELECT count(*) FROM pg_tables WHERE schemaname = 'private'")
        )
    # Phase 11 added duo_members, moderation_cases, moderation_actions, outbox_events;
    # Phase 13 duo_messages, message_reactions, user_settings.
    # Phase 14: activity_runs, activity_answers, duo_moments. Phase 15: duo_invitations,
    # duo_queue_items, duo_track_reactions, duo_scene_reactions, duo_media_states.
    # Phases 17-20: notifications, payment_orders,
    # payment_webhook_events, admin_users, admin_sessions.
    # The Campus feed: campus_posts, campus_post_likes.
    # Then message_hides ("delete for me") and id_card_checks; then swap_bonuses and
    # deleted_accounts; then reviewer_access (a payment gateway's reviewer).
    # Less confessions and confession_loves, removed with the feature; plus
    # swap_packs, the add-on swaps bought on top of a plan, and chat_requests,
    # the ask to talk to somebody a Campus game was played with, and
    # music_tracks, the catalogue a post can be set to, and campus_post_views,
    # who watched a story; and set_me_up_picks, the one person picked for a
    # student each period; and payment_refunds, each refund and where it stands.
    # Less face_references: profile photos are no longer compared with the live check.
    assert public_tables == 62
    assert private_tables == 2


async def _launch_college(engine: AsyncEngine) -> list[tuple[object, ...]]:
    async with engine.connect() as connection:
        rows = (
            await connection.execute(
                text(
                    "SELECT c.slug, c.name, d.domain, d.allow_google_sign_in, "
                    "c.is_active AND d.is_active "
                    "FROM colleges c JOIN college_domains d ON d.college_id = c.id "
                    "WHERE c.slug = 'mits-gwalior'"
                )
            )
        ).all()
    return [tuple(row) for row in rows]


async def test_launch_college_is_seeded_and_reversible(
    migrated_database: str, db_engine: AsyncEngine
) -> None:
    await run_alembic(migrated_database, "downgrade", "f342c288268b")
    assert await _launch_college(db_engine) == []
    await run_alembic(migrated_database, "upgrade", "head")
    assert await _launch_college(db_engine) == [
        ("mits-gwalior", "MITS Gwalior", "mitsgwl.ac.in", True, True)
    ]


async def test_plan_reference_data(db_engine: AsyncEngine) -> None:
    async with db_engine.connect() as connection:
        rows = (
            await connection.execute(
                text(
                    "SELECT id, price_paise, currency, period, likes_per_period, "
                    "message_allowance, feature_use_allowance, is_active, quota_period_days "
                    "FROM plans"
                )
            )
        ).all()
    # Three tiers, and the retired weekly Crush+ that undercut them. NULL is
    # unlimited.
    # Crush+ is bought for thirty days but refills 15 swaps a week, so its
    # likes_per_period is a week's worth, not the month's sixty.
    assert {row[0]: tuple(row)[1:] for row in rows} == {
        "free": (0, "INR", "week", 7, 1, 1, True, None),
        "crush_weekly": (4900, "INR", "week", 15, None, 10, True, None),
        "crush_plus_weekly": (2900, "INR", "week", 25, None, None, False, None),
        "crush_plus_monthly": (9900, "INR", "month", 15, None, None, True, 7),
    }


# The revision before the indexes for a full campus, which are built CONCURRENTLY.
BEFORE_CONCURRENT_INDEXES = "9c4e1a7b3d52"


async def _invalid_indexes(engine: AsyncEngine) -> int:
    async with engine.connect() as connection:
        found = await connection.scalar(text("SELECT count(*) FROM pg_index WHERE NOT indisvalid"))
    return int(found or 0)


async def test_an_interrupted_index_build_is_redone_on_the_next_start(
    migrated_database: str, db_engine: AsyncEngine
) -> None:
    await run_alembic(migrated_database, "downgrade", BEFORE_CONCURRENT_INDEXES)
    async with db_engine.begin() as connection:
        # Where a stopped run left off: one index built, and the next as an
        # interrupted CREATE INDEX CONCURRENTLY leaves it, there but invalid.
        await connection.execute(
            text(
                "CREATE INDEX ix_duo_moments_run_id ON duo_moments (run_id) "
                "WHERE run_id IS NOT NULL"
            )
        )
        await connection.execute(
            text("CREATE INDEX ix_activity_runs_completed_at ON activity_runs (completed_at)")
        )
        await connection.execute(
            text(
                "UPDATE pg_index SET indisvalid = false "
                "WHERE indexrelid = 'ix_activity_runs_completed_at'::regclass"
            )
        )
    await run_alembic(migrated_database, "upgrade", "head")
    assert await _invalid_indexes(db_engine) == 0
    async with db_engine.connect() as connection:
        rebuilt = await connection.scalar(
            text("SELECT pg_get_indexdef('ix_activity_runs_completed_at'::regclass)")
        )
    assert "WHERE" in str(rebuilt)  # the migration's index, not the broken one
    await run_alembic(migrated_database, "check")


def _container_starting() -> subprocess.Popen[str]:
    """``alembic upgrade head`` in a process of its own, as each API container runs it."""
    env = {
        **{k: v for k, v in os.environ.items() if not k.upper().startswith(("APP_", "MEDIA_"))},
        "APP_ENV": "test",
        "DATABASE_URL": TEST_DATABASE_URL,
        "REDIS_URL": TEST_REDIS_URL,
        "AUTH_SECRET": TEST_AUTH_SECRET,
        "FIELD_ENCRYPTION_KEYS": TEST_FIELD_KEYS,
        "MEDIA_BUCKET": "campus-crush-media-test",
    }
    return subprocess.Popen(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )


async def _until(engine: AsyncEngine, condition: str, within: float = 60.0) -> None:
    deadline = time.monotonic() + within
    while time.monotonic() < deadline:
        async with engine.connect() as connection:
            if await connection.scalar(text(condition)):
                return
        await asyncio.sleep(0.2)
    raise AssertionError(f"not within {within}s: {condition}")


async def test_two_containers_starting_at_once_migrate_once(
    migrated_database: str, db_engine: AsyncEngine
) -> None:
    """A CONCURRENTLY build commits part way through its migration. The second
    container must still wait for the first to finish, and the first's build must
    not end up waiting for the second."""
    await run_alembic(migrated_database, "downgrade", BEFORE_CONCURRENT_INDEXES)
    containers: list[subprocess.Popen[str]] = []
    try:
        async with db_engine.connect() as writer:
            # A write in progress holds the first container's build part way through.
            await writer.execute(text("LOCK TABLE duo_messages IN ROW EXCLUSIVE MODE"))
            containers.append(_container_starting())
            await _until(db_engine, "SELECT to_regclass('ix_duo_messages_sender_id') IS NOT NULL")
            containers.append(_container_starting())
            # The second is waiting its turn.
            await _until(
                db_engine,
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() "
                "AND query LIKE 'SELECT pg_try_advisory_lock%' AND pid <> pg_backend_pid())",
            )
        for container in containers:
            output, _ = await asyncio.to_thread(container.communicate, timeout=120)
            assert container.returncode == 0, output
    finally:
        for container in containers:
            if container.poll() is None:
                container.kill()
    assert await _invalid_indexes(db_engine) == 0
    await run_alembic(migrated_database, "check")
