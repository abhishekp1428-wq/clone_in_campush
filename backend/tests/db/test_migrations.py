"""The schema is created only by migrations, and migrations match the models."""

from __future__ import annotations

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.dbutil import run_alembic

pytestmark = pytest.mark.integration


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
    # student each period; and payment_refunds, each refund and where it stands;
    # and Campus Games: campus_game_rooms, campus_game_players,
    # campus_game_invites, campus_game_stats.
    assert public_tables == 65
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
