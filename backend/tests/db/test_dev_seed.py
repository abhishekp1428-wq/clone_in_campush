"""`python -m app.cli seed dev`: demo students that are real, discoverable
students locally, with a post each on Campus, and refused anywhere else."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app import dev_seed
from app.core.config import AppEnv, Settings
from app.db.models import CampusPost, DuoMember, Like, Match, MediaAsset, User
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


async def test_liking_a_demo_student_makes_a_match(auth: AuthHarness) -> None:
    """Demo students have already liked the real students on their campus, so a
    swipe right goes through the real path and comes back a match."""
    settings, storage = parts(auth)
    local = settings.model_copy(update={"app_env": AppEnv.LOCAL})
    cipher = auth.app.state.field_cipher
    student = await make_student(auth)

    seeded = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=2, college_slug=COLLEGE
    )
    assert seeded.likes == 2
    assert "2 new likes" in dev_seed.summary(seeded)

    # Only real students are liked: the demo students don't like each other.
    likes = (await auth.db.scalars(select(Like))).all()
    assert {like.to_user_id for like in likes} == {student.user_id}

    items = (await auth.client.get("/v1/discovery/feed")).json()["items"]
    assert len(items) == 2
    liked = await auth.client.post(
        "/v1/likes",
        json={"profileId": items[0]["profile"]["id"]},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert liked.status_code == 200, liked.text
    assert liked.json()["outcome"] == "matched"
    assert len((await auth.client.get("/v1/matches")).json()["items"]) == 1

    # Running it again adds nothing new, and reaches a student who joined since.
    again = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=2, college_slug=COLLEGE
    )
    assert again.likes == 0
    await make_student(auth)
    later = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=2, college_slug=COLLEGE
    )
    assert later.likes == 2

    # Removing the demo students takes their likes and the match with them.
    await dev_seed.remove_students(auth.db, storage, local)
    assert await auth.db.scalar(select(func.count()).select_from(Like)) == 0
    assert await auth.db.scalar(select(func.count()).select_from(Match)) == 0


async def test_seeding_again_brings_back_expired_campus_posts(auth: AuthHarness) -> None:
    """Posts last a day, so the demo feed would otherwise stay empty for good:
    existing demo students are left alone except for that."""
    settings, storage = parts(auth)
    local = settings.model_copy(update={"app_env": AppEnv.LOCAL})
    cipher = auth.app.state.field_cipher
    await make_student(auth)
    await dev_seed.seed_students(auth.db, storage, cipher, local, count=2, college_slug=COLLEGE)

    await auth.db.execute(
        update(CampusPost).values(expires_at=datetime.now(UTC) - timedelta(hours=1))
    )
    await auth.db.commit()
    assert (await auth.client.get("/v1/campus/feed")).json()["posts"] == []

    await dev_seed.seed_students(auth.db, storage, cipher, local, count=2, college_slug=COLLEGE)
    assert len((await auth.client.get("/v1/campus/feed")).json()["posts"]) == 2

    # A post that is still live isn't doubled.
    await dev_seed.seed_students(auth.db, storage, cipher, local, count=2, college_slug=COLLEGE)
    assert len((await auth.client.get("/v1/campus/feed")).json()["posts"]) == 2


async def test_a_like_made_before_seeding_becomes_a_match(auth: AuthHarness) -> None:
    """A student who liked a demo student before it liked them back would
    otherwise be stuck: a mutual like, no match, and the card gone from Discover."""
    settings, storage = parts(auth)
    local = settings.model_copy(update={"app_env": AppEnv.LOCAL})
    cipher = auth.app.state.field_cipher
    await dev_seed.seed_students(auth.db, storage, cipher, local, count=1, college_slug=COLLEGE)
    student = await make_student(auth)  # joined after the seed: no like from the demo yet

    items = (await auth.client.get("/v1/discovery/feed")).json()["items"]
    liked = await auth.client.post(
        "/v1/likes",
        json={"profileId": items[0]["profile"]["id"]},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert liked.json()["outcome"] == "liked"
    assert (await auth.client.get("/v1/matches")).json()["items"] == []

    seeded = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=1, college_slug=COLLEGE
    )
    assert (seeded.likes, seeded.matches) == (1, 1)
    assert "1 new matches" in dev_seed.summary(seeded)
    assert len((await auth.client.get("/v1/matches")).json()["items"]) == 1
    members = await auth.db.scalars(select(DuoMember.user_id))
    assert student.user_id in set(members)

    # Done once: running it again changes nothing.
    again = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=1, college_slug=COLLEGE
    )
    assert (again.likes, again.matches) == (0, 0)
    assert len((await auth.client.get("/v1/matches")).json()["items"]) == 1

    # Someone who unmatched meant it: seeding doesn't bring the match back.
    match_id = (await auth.client.get("/v1/matches")).json()["items"][0]["matchId"]
    assert (await auth.client.post(f"/v1/matches/{match_id}/unmatch")).status_code == 204
    after = await dev_seed.seed_students(
        auth.db, storage, cipher, local, count=1, college_slug=COLLEGE
    )
    assert after.matches == 0
    assert (await auth.client.get("/v1/matches")).json()["items"] == []
