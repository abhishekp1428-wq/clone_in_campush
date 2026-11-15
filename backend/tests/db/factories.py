"""Test-only row factories (never used by application code)."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ids import uuid7
from app.db.enums import Identity, MediaPurpose, MediaStatus
from app.db.models import (
    College,
    CollegeDomain,
    CollegeMembership,
    MediaAsset,
    Profile,
    User,
)


async def make_college(
    session: AsyncSession,
    domain: str = "example.edu",
    *,
    slug: str | None = None,
    google: bool = True,
    college_active: bool = True,
    domain_active: bool = True,
) -> tuple[College, CollegeDomain]:
    """A college with one email domain (committed, so the app under test sees it)."""
    college = College(
        slug=slug or f"college-{uuid.uuid4().hex[:8]}",
        name="Test College",
        city="Gwalior",
        is_active=college_active,
    )
    session.add(college)
    await session.flush()
    row = CollegeDomain(
        college_id=college.id,
        domain=domain,
        is_active=domain_active,
        allow_google_sign_in=google,
    )
    session.add(row)
    await session.commit()
    return college, row


async def make_user(session: AsyncSession, email: str | None = None) -> User:
    user = User(email=email or f"user-{uuid.uuid4().hex[:10]}@example.edu")
    session.add(user)
    await session.flush()
    return user


async def make_profile(
    session: AsyncSession,
    user: User,
    username: str | None = None,
    college_id: uuid.UUID | None = None,
) -> Profile:
    # A handle is unique per campus, so a profile needs one. Their own if the
    # membership is there (the app's own path), otherwise any campus that
    # exists, so the low-level tests that build a bare user still work.
    if college_id is None:
        college_id = await session.scalar(
            select(CollegeMembership.college_id).where(CollegeMembership.user_id == user.id)
        )
    if college_id is None:
        college_id = await session.scalar(select(College.id).limit(1))
    if college_id is None:
        college_id = (await make_college(session, f"c{uuid.uuid4().hex[:8]}.edu"))[0].id
    profile = Profile(
        user_id=user.id,
        college_id=college_id,
        username=username or f"u{uuid.uuid4().hex[:12]}",
        name="Test Student",
        birth_date=date(2004, 5, 17),
        identity=Identity.WOMAN,
        program="B.Tech CSE",
        year="2nd year",
        semester="Semester 3",
        graduation_year="2028",
        city="Gwalior",
        bio="Tea, trees and terrible puns.",
    )
    session.add(profile)
    await session.flush()
    return profile


async def make_media(session: AsyncSession, owner: User) -> MediaAsset:
    asset_id = uuid7()
    asset = MediaAsset(
        id=asset_id,
        owner_id=owner.id,
        purpose=MediaPurpose.PROFILE_PHOTO,
        status=MediaStatus.READY,
        content_type="image/jpeg",
        declared_bytes=1234,
        original_key=f"uploads/{owner.id}/{asset_id}/original",
        upload_expires_at=datetime.now(UTC) + timedelta(minutes=15),
    )
    session.add(asset)
    await session.flush()
    return asset
