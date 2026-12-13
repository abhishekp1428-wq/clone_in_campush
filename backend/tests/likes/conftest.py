"""Likes tests: a real signed-in student (their own profile and photos, made
through the API) liking many quickly-made students on the same campus."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import select

from app.db.enums import MembershipMethod
from app.db.models import College, CollegeMembership, ProfilePhoto
from app.modules.likes import admin
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.db.factories import make_media, make_profile, make_user


@dataclass(frozen=True)
class Target:
    user_id: uuid.UUID
    public_id: str
    email: str


async def likeable(harness: AuthHarness, college_slug: str = "test-college") -> Target:
    """Someone Discover would show: verified, on the campus, finished profile, a photo.
    Made straight in the database (the like tests need many of them)."""
    db = harness.db
    college = await db.scalar(select(College).where(College.slug == college_slug))
    assert college is not None
    user = await make_user(db)
    user.human_verified_at = datetime.now(UTC)
    user.id_verified_at = datetime.now(UTC)
    db.add(
        CollegeMembership(
            user_id=user.id,
            college_id=college.id,
            verified_email=user.email,
            method=MembershipMethod.EMAIL_OTP,
            verified_at=datetime.now(UTC),
        )
    )
    profile = await make_profile(db, user)
    profile.onboarding_completed_at = datetime.now(UTC)
    profile.has_ready_photo = True
    asset = await make_media(db, user)
    asset.variants = {
        "large": f"media/{asset.id}/large.jpg",
        "small": f"media/{asset.id}/small.jpg",
    }
    db.add(ProfilePhoto(user_id=user.id, media_asset_id=asset.id, position=0))
    await db.commit()
    return Target(user_id=user.id, public_id=str(profile.public_id), email=user.email)


async def like(
    harness: AuthHarness, target: Target | str, key: str | None = None
) -> httpx.Response:
    public_id = target if isinstance(target, str) else target.public_id
    headers = {"Idempotency-Key": key or uuid.uuid4().hex}
    return await harness.client.post("/v1/likes", json={"profileId": public_id}, headers=headers)


async def liked(
    harness: AuthHarness, target: Target | str, key: str | None = None
) -> dict[str, Any]:
    response = await like(harness, target, key)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def quota(harness: AuthHarness) -> dict[str, Any]:
    response = await harness.client.get("/v1/me/like-quota")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def grant(harness: AuthHarness, email: str, plan: str, days: int = 30) -> None:
    await admin.grant(harness.db, email=email, plan_id=plan, days=days, note="test")
