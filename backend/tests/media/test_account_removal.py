"""Removing a user row takes their media rows with it (the database cascade that
account deletion will rely on; it must delete the stored objects first)."""

from __future__ import annotations

import uuid

from sqlalchemy import delete, func, select

from app.db.models import MediaAsset, MediaProcessingJob, ProfilePhoto, User
from tests.auth.conftest import AuthHarness
from tests.media.helpers import ready_photo, set_photos
from tests.profiles.conftest import verified_student


async def test_deleting_a_user_cascades_to_their_media(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    photos = [(await ready_photo(auth))["id"] for _ in range(2)]
    assert (await set_photos(auth, photos)).status_code == 200
    user_id = uuid.UUID(student["user"]["id"])

    await auth.db.execute(delete(User).where(User.id == user_id))
    await auth.db.commit()

    for model, column in (
        (MediaAsset, MediaAsset.owner_id),
        (ProfilePhoto, ProfilePhoto.user_id),
    ):
        remaining = await auth.db.scalar(
            select(func.count()).select_from(model).where(column == user_id)
        )
        assert remaining == 0
    jobs = await auth.db.scalar(
        select(func.count())
        .select_from(MediaProcessingJob)
        .where(MediaProcessingJob.media_asset_id.in_([uuid.UUID(p) for p in photos]))
    )
    assert jobs == 0
