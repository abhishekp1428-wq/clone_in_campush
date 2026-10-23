"""`python -m app.cli seed dev`: demo students that are real, discoverable
students locally, with a post each on Campus, and refused anywhere else."""

from __future__ import annotations

import pytest
from sqlalchemy import func, select

from app import dev_seed
from app.core.config import AppEnv, Settings
from app.db.models import MediaAsset, User
from app.db.seeding import SeedingNotAllowedError
from app.infra.storage import ObjectStorage
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import feed_ids, make_student

COLLEGE = "test-college"


def parts(harness: AuthHarness) -> tuple[Settings, ObjectStorage]:
    settings: Settings = harness.app.state.settings
    storage: ObjectStorage = harness.app.state.media_storage
    return settings, storage


async def test_seeding_is_refused_outside_local_and_development(auth: AuthHarness) -> None:
    settings, storage = parts(auth)
    for env in (AppEnv.TEST, AppEnv.STAGING, AppEnv.PRODUCTION):
        refused = settings.model_copy(update={"app_env": env})
        with pytest.raises(SeedingNotAllowedError):
            await dev_seed.seed_students(
                auth.db, storage, auth.app.state.field_cipher, refused, count=1
            )
        with pytest.raises(SeedingNotAllowedError):
            await dev_seed.remove_students(auth.db, storage, refused)
    assert await auth.db.scalar(select(func.count()).select_from(User)) == 0


async def test_demo_students_are_real_students_and_can_be_removed(auth: AuthHarness) -> None:
    settings, storage = parts(auth)
    local = settings.model_copy(update={"app_env": AppEnv.LOCAL})
    cipher = auth.app.state.field_cipher
    await make_student(auth)  # a real student on the same campus, signed in

    seeded = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=3, college_slug=COLLEGE
    )
    assert seeded.created == [f"dev-seed-{n}@example.edu" for n in (1, 2, 3)]
    again = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=3, college_slug=COLLEGE
    )
    assert (again.created, len(again.existing)) == ([], 3)

    # Discover shows them like anyone else: finished profiles with processed photos.
    items = (await auth.client.get("/v1/discovery/feed")).json()["items"]
    assert len(items) == 3
    for item in items:
        profile = item["profile"]
        assert len(profile["photos"]) == 2
        assert profile["bio"] == "A demo student, made for trying Campus Crush locally."
    assets = (await auth.db.scalars(select(MediaAsset))).all()
    seeded_assets = [asset for asset in assets if asset.moderation == {
        "provider": "dev_seed", "decision": "approved", "labels": []
    }]  # fmt: skip
    # Two profile photos each, plus the one on their Campus post.
    assert len(seeded_assets) == 9

    # Campus shows their posts the same way, each with its photo and caption.
    posts = (await auth.client.get("/v1/campus/feed")).json()["posts"]
    assert len(posts) == 3
    for post in posts:
        assert post["photo"]["url"]
        assert post["caption"]
        assert post["likeCount"] is None  # someone else's post
    key = str(seeded_assets[0].variants["large"])
    assert await storage.head(key) is not None

    assert await dev_seed.remove_students(auth.db, storage, local) == 3
    assert await feed_ids(auth) == []
    assert (await auth.client.get("/v1/campus/feed")).json()["posts"] == []
    assert await storage.head(key) is None
    remaining = await auth.db.scalar(
        select(func.count()).select_from(User).where(User.email.startswith("dev-seed-"))
    )
    assert remaining == 0


async def test_unknown_or_bad_requests_are_explained(auth: AuthHarness) -> None:
    settings, storage = parts(auth)
    local = settings.model_copy(update={"app_env": AppEnv.LOCAL})
    cipher = auth.app.state.field_cipher
    with pytest.raises(dev_seed.SeedError, match="no active college"):
        await dev_seed.seed_students(
            auth.db, storage, cipher, local, count=1, college_slug="nowhere"
        )
    with pytest.raises(dev_seed.SeedError, match="count must be"):
        await dev_seed.seed_students(auth.db, storage, cipher, local, count=0, college_slug=COLLEGE)


def test_the_cli_takes_seed_commands() -> None:
    from app.cli import _parser

    dev = _parser().parse_args(["seed", "dev", "--count", "5", "--college", "x"])
    assert (dev.group, dev.command, dev.count, dev.college) == ("seed", "dev", 5, "x")
    assert _parser().parse_args(["seed", "remove-dev"]).command == "remove-dev"
