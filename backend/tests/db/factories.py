"""Test-only row factories (never used by application code)."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ids import uuid7
from app.db.enums import Identity, MediaPurpose, MediaStatus
from app.db.models import MediaAsset, Profile, User


async def make_user(session: AsyncSession, email: str | None = None) -> User:
    user = User(email=email or f"user-{uuid.uuid4().hex[:10]}@example.edu")
    session.add(user)
    await session.flush()
    return user


async def make_profile(session: AsyncSession, user: User, username: str | None = None) -> Profile:
    profile = Profile(
        user_id=user.id,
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
