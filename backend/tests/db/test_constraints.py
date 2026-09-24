"""Constraints, cascades and transactions behave as the business rules require."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.enums import AuthProvider, SelectionCategory
from app.db.models import (
    AuthIdentity,
    Block,
    CollegeDomain,
    Like,
    Match,
    MediaProcessingJob,
    OnboardingDraft,
    Pass,
    PrivateRedFlag,
    ProfilePhoto,
    ProfileSelection,
    QuotaPeriod,
    User,
    UserSession,
)
from tests.db.factories import make_media, make_profile, make_user

pytestmark = pytest.mark.integration


async def _expect_integrity_error(session: AsyncSession, row: object) -> None:
    session.add(row)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()


async def test_user_email_is_unique_and_lowercase(db_session: AsyncSession) -> None:
    await make_user(db_session, "someone@example.edu")
    await db_session.commit()
    await _expect_integrity_error(db_session, User(email="someone@example.edu"))
    await _expect_integrity_error(db_session, User(email="Mixed@Example.edu"))


async def test_college_domain_lowercase(db_session: AsyncSession) -> None:
    from app.db.models import College

    college = College(slug="test-college", name="Test College", city="Gwalior")
    db_session.add(college)
    await db_session.flush()
    await _expect_integrity_error(
        db_session, CollegeDomain(college_id=college.id, domain="Example.EDU")
    )


async def test_one_like_per_direction_and_never_self(db_session: AsyncSession) -> None:
    a_id = (await make_user(db_session)).id
    b_id = (await make_user(db_session)).id
    db_session.add(Like(from_user_id=a_id, to_user_id=b_id))
    await db_session.commit()
    await _expect_integrity_error(db_session, Like(from_user_id=a_id, to_user_id=b_id))
    await _expect_integrity_error(db_session, Like(from_user_id=a_id, to_user_id=a_id))
    # The other direction is a different like.
    db_session.add(Like(from_user_id=b_id, to_user_id=a_id))
    await db_session.commit()


async def test_match_pair_is_ordered_and_unique(db_session: AsyncSession) -> None:
    a = await make_user(db_session)
    b = await make_user(db_session)
    low, high = sorted([a.id, b.id])
    db_session.add(Match(user_low_id=low, user_high_id=high))
    await db_session.commit()
    await _expect_integrity_error(db_session, Match(user_low_id=low, user_high_id=high))
    await _expect_integrity_error(db_session, Match(user_low_id=high, user_high_id=low))


async def test_quota_used_can_never_exceed_allowance(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    now = datetime.now(UTC)
    period = QuotaPeriod(
        user_id=user.id,
        plan_id="free",
        period_start=now,
        period_end=now + timedelta(days=7),
        allowance=7,
        used=7,
    )
    db_session.add(period)
    await db_session.commit()
    period.used = 8
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


async def test_passes_and_blocks_reject_self(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    await _expect_integrity_error(db_session, Pass(from_user_id=user.id, to_user_id=user.id))
    await _expect_integrity_error(db_session, Block(blocker_id=user.id, blocked_id=user.id))


async def test_auth_identity_unique_per_provider_subject(db_session: AsyncSession) -> None:
    a = await make_user(db_session)
    b = await make_user(db_session)
    db_session.add(
        AuthIdentity(user_id=a.id, provider=AuthProvider.GOOGLE, subject="123", email=a.email)
    )
    await db_session.commit()
    await _expect_integrity_error(
        db_session,
        AuthIdentity(user_id=b.id, provider=AuthProvider.GOOGLE, subject="123", email=b.email),
    )


async def test_enum_columns_reject_unknown_values(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    await db_session.commit()
    with pytest.raises(IntegrityError):
        await db_session.execute(
            text("UPDATE users SET status = 'superuser' WHERE id = :id"), {"id": user.id}
        )
    await db_session.rollback()


async def test_red_flag_row_holds_exactly_one_value(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    await _expect_integrity_error(db_session, PrivateRedFlag(user_id=user.id))
    user = await make_user(db_session)
    await _expect_integrity_error(
        db_session,
        PrivateRedFlag(user_id=user.id, red_flag_id="flaky", custom_text_encrypted=b"x"),
    )


async def test_deleting_a_user_cascades_to_owned_rows(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    other = await make_user(db_session)
    await make_profile(db_session, user)
    now = datetime.now(UTC)
    db_session.add_all(
        [
            UserSession(
                user_id=user.id,
                token_hash="a" * 64,
                expires_at=now + timedelta(days=1),
                last_seen_at=now,
            ),
            Like(from_user_id=user.id, to_user_id=other.id),
            PrivateRedFlag(user_id=user.id, red_flag_id="flaky"),
            OnboardingDraft(user_id=user.id, phase="question", data_encrypted=b"x"),
            ProfileSelection(
                user_id=user.id, category=SelectionCategory.INTEREST, value="Music", position=0
            ),
        ]
    )
    await db_session.commit()

    await db_session.delete(user)
    await db_session.commit()

    for model in (UserSession, Like, PrivateRedFlag, OnboardingDraft, ProfileSelection):
        count = await db_session.scalar(select(func.count()).select_from(model))
        assert count == 0, model.__name__
    # The other user is untouched.
    assert await db_session.get(User, other.id) is not None


async def test_photo_positions_can_be_swapped_in_one_transaction(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    first = await make_media(db_session, user)
    second = await make_media(db_session, user)
    p0 = ProfilePhoto(user_id=user.id, media_asset_id=first.id, position=0)
    p1 = ProfilePhoto(user_id=user.id, media_asset_id=second.id, position=1)
    db_session.add_all([p0, p1])
    await db_session.commit()

    # Deferred uniqueness: a swap is only checked at commit.
    p0.position, p1.position = 1, 0
    await db_session.commit()

    # A real duplicate still fails at commit.
    p0.position = 0
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()


async def test_one_processing_job_per_asset(db_session: AsyncSession) -> None:
    user = await make_user(db_session)
    asset = await make_media(db_session, user)
    now = datetime.now(UTC)
    db_session.add(MediaProcessingJob(media_asset_id=asset.id, available_at=now))
    await db_session.commit()
    await _expect_integrity_error(
        db_session, MediaProcessingJob(media_asset_id=asset.id, available_at=now)
    )


async def test_concurrent_duplicate_likes_one_wins(db_engine: AsyncEngine) -> None:
    """Two transactions inserting the same like at the same time: exactly one commits."""
    maker = async_sessionmaker(db_engine, expire_on_commit=False)
    async with maker() as setup:
        a = await make_user(setup)
        b = await make_user(setup)
        await setup.commit()

    async def insert() -> bool:
        async with maker() as session:
            session.add(Like(from_user_id=a.id, to_user_id=b.id))
            try:
                await session.commit()
                return True
            except IntegrityError:
                await session.rollback()
                return False

    results = await asyncio.gather(insert(), insert(), insert())
    assert sorted(results) == [False, False, True]
