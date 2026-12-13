"""Discover tests: several students on one campus (and one elsewhere), each with a
real finished profile and real photos, switched between by their session cookies."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

import httpx
from sqlalchemy import select, update

from app.db.models import Like, Match, ProfilePhoto, User
from app.infra.storage import ObjectStorage
from app.modules.moderation.actions import Operator, remove_content
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.db.factories import make_college
from tests.profiles.conftest import complete, new_email, verified_student

OTHER_COLLEGE_DOMAIN = "elsewhere.edu"


@dataclass
class Student:
    user_id: uuid.UUID
    public_id: str
    username: str
    cookies: httpx.Cookies


async def make_student(
    harness: AuthHarness, *, email: str | None = None, **answers: Any
) -> Student:
    """A new student with a finished profile (two processed photos); stays signed in."""
    harness.client.cookies.clear()
    signed = await verified_student(harness, email or new_email())
    status, profile = await complete(harness, **answers)
    assert status == 201, profile
    public = await harness.client.get(f"/v1/profiles/{profile['username']}")
    assert public.status_code == 200, public.text
    return Student(
        user_id=uuid.UUID(signed["user"]["id"]),
        public_id=public.json()["id"],
        username=profile["username"],
        cookies=httpx.Cookies(harness.client.cookies),
    )


async def other_campus_student(harness: AuthHarness, **answers: Any) -> Student:
    await make_college(harness.db, OTHER_COLLEGE_DOMAIN, slug="elsewhere")
    return await make_student(
        harness, email=f"student-{uuid.uuid4().hex[:8]}@{OTHER_COLLEGE_DOMAIN}", **answers
    )


def act_as(harness: AuthHarness, student: Student) -> None:
    harness.client.cookies = httpx.Cookies(student.cookies)


async def feed(harness: AuthHarness, **params: Any) -> dict[str, Any]:
    response = await harness.client.get("/v1/discovery/feed", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def feed_ids(harness: AuthHarness, **params: Any) -> list[str]:
    return [item["profile"]["id"] for item in (await feed(harness, **params))["items"]]


async def whole_deck(harness: AuthHarness, limit: int = 20) -> list[str]:
    ids: list[str] = []
    cursor: str | None = None
    while True:
        params: dict[str, Any] = {"limit": limit}
        if cursor:
            params["cursor"] = cursor
        page = await feed(harness, **params)
        ids.extend(item["profile"]["id"] for item in page["items"])
        cursor = page["nextCursor"]
        if cursor is None:
            return ids


async def set_preferences(harness: AuthHarness, **preferences: Any) -> httpx.Response:
    return await harness.client.put("/v1/me/discovery-preferences", json=preferences)


async def like_directly(harness: AuthHarness, source: Student, target: Student) -> None:
    """A like row (liking itself is Phase 10's endpoint)."""
    harness.db.add(Like(from_user_id=source.user_id, to_user_id=target.user_id))
    await harness.db.commit()


async def match_directly(harness: AuthHarness, a: Student, b: Student) -> None:
    low, high = sorted((a.user_id, b.user_id))
    harness.db.add(Match(user_low_id=low, user_high_id=high))
    await harness.db.commit()


async def suspend(harness: AuthHarness, student: Student) -> None:
    await harness.db.execute(
        update(User).where(User.id == student.user_id).values(status="suspended")
    )
    await harness.db.commit()


async def take_photos_down(harness: AuthHarness, user_id: uuid.UUID) -> None:
    """A moderator removes every photo of theirs (moderators may go below the minimum)."""
    photos = (
        await harness.db.scalars(
            select(ProfilePhoto.media_asset_id).where(ProfilePhoto.user_id == user_id)
        )
    ).all()
    assert photos
    for photo in photos:
        await remove_content(
            harness.db,
            ObjectStorage(harness.app.state.settings),
            kind="photo",
            content_id=photo,
            reason="Checked the report against the guidelines.",
            operator=Operator(label="test operator"),
        )
