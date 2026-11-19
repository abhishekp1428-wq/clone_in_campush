"""Campus posts: who sees them, posting, likes, reports, deleting and expiry."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.db.enums import CaseStatus, MediaStatus, ReportReason, ReportStatus, ReportSubject
from app.db.models import CampusPost, MediaAsset, ModerationCase, Report
from app.modules.campus.service import POST_LIFETIME, expire_posts
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import (
    act_as,
    campus_photo,
    feed,
    feed_ids,
    make_student,
    other_campus_student,
    post_photo,
    report_post,
)
from tests.discovery.conftest import suspend
from tests.profiles.conftest import verified_student


async def test_campus_needs_a_finished_profile(auth: AuthHarness) -> None:
    await verified_student(auth)
    response = await auth.client.get("/v1/campus/feed")
    assert response.status_code == 403
    assert response.json()["code"] == "profile_required"


async def test_a_post_reaches_its_campus_and_nobody_else(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Kavya Iyer")
    post = await post_photo(auth, caption="  First   day\nback  ")
    assert post["mine"] is True
    assert post["likeCount"] == 0
    assert post["caption"] == "First day back"
    assert post["author"]["publicId"] == author.public_id
    assert post["author"]["name"] == "Kavya Iyer"
    assert post["author"]["photoUrl"]
    lifetime = datetime.fromisoformat(post["expiresAt"]) - datetime.fromisoformat(post["createdAt"])
    assert lifetime == POST_LIFETIME

    viewer = await make_student(auth)
    page = await feed(auth)
    (seen,) = page["posts"]
    assert seen["id"] == post["id"]
    assert seen["mine"] is False
    assert seen["likeCount"] is None  # only the author sees the count
    assert seen["photo"]["url"]
    assert page["nextCursor"] is None

    await other_campus_student(auth)
    assert await feed_ids(auth) == []
    act_as(auth, viewer)
    assert await feed_ids(auth) == [post["id"]]


async def test_post_and_profile_photos_never_cross(auth: AuthHarness) -> None:
    await make_student(auth)
    profile_photo = await campus_photo(auth, purpose="profile_photo")
    response = await auth.client.post(
        "/v1/campus/posts", json={"mediaAssetId": profile_photo, "caption": ""}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "photo_not_found"

    post_asset = await campus_photo(auth)
    photos = (await auth.client.get("/v1/profile/me/photos")).json()["photos"]
    response = await auth.client.put(
        "/v1/profile/me/photos", json={"assetIds": [p["id"] for p in photos] + [post_asset]}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "photo_not_found"


async def test_a_photo_is_posted_once(auth: AuthHarness) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    first = await auth.client.post("/v1/campus/posts", json={"mediaAssetId": asset_id})
    assert first.status_code == 201
    again = await auth.client.post("/v1/campus/posts", json={"mediaAssetId": asset_id})
    assert again.status_code == 409


async def test_captions_are_limited(auth: AuthHarness) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    response = await auth.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": "x" * 221}
    )
    assert response.status_code == 422


async def test_likes_count_only_for_the_author(auth: AuthHarness) -> None:
    author = await make_student(auth)
    post = await post_photo(auth)
    own = await auth.client.put(f"/v1/campus/posts/{post['id']}/like")
    assert own.status_code == 422

    fan = await make_student(auth)
    for _ in range(2):  # liking twice is one like
        liked = await auth.client.put(f"/v1/campus/posts/{post['id']}/like")
        assert liked.status_code == 200, liked.text
        assert liked.json() == {"liked": True, "likeCount": None}
    (seen,) = (await feed(auth))["posts"]
    assert seen["likedByMe"] is True
    assert seen["likeCount"] is None

    await make_student(auth)
    assert (await auth.client.put(f"/v1/campus/posts/{post['id']}/like")).status_code == 200

    act_as(auth, author)
    (mine,) = (await feed(auth))["posts"]
    assert mine["likeCount"] == 2

    act_as(auth, fan)
    unliked = await auth.client.delete(f"/v1/campus/posts/{post['id']}/like")
    assert unliked.json()["liked"] is False
    act_as(auth, author)
    (mine,) = (await feed(auth))["posts"]
    assert mine["likeCount"] == 1


async def test_blocks_hide_posts_both_ways(auth: AuthHarness) -> None:
    author = await make_student(auth)
    post = await post_photo(auth)
    viewer = await make_student(auth)
    assert await feed_ids(auth) == [post["id"]]

    act_as(auth, author)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": viewer.public_id})
    assert blocked.status_code == 204

    act_as(auth, viewer)
    assert await feed_ids(auth) == []
    assert (await auth.client.put(f"/v1/campus/posts/{post['id']}/like")).status_code == 404


async def test_inactive_authors_disappear(auth: AuthHarness) -> None:
    author = await make_student(auth)
    post = await post_photo(auth)
    await make_student(auth)
    await suspend(auth, author)
    assert post["id"] not in await feed_ids(auth)


async def test_reporting_hides_the_author_and_three_reports_hide_the_post(
    auth: AuthHarness,
) -> None:
    await make_student(auth)
    post = await post_photo(auth)
    reporters = [await make_student(auth) for _ in range(3)]
    bystander = await make_student(auth)

    act_as(auth, reporters[0])
    assert (await report_post(auth, post["id"])).status_code == 204
    assert (await report_post(auth, post["id"])).status_code == 204  # again: changes nothing
    assert await feed_ids(auth) == []  # gone for the reporter at once
    act_as(auth, bystander)
    assert await feed_ids(auth) == [post["id"]]

    for reporter in reporters[1:]:
        act_as(auth, reporter)
        assert (await report_post(auth, post["id"])).status_code == 204
    act_as(auth, bystander)
    assert await feed_ids(auth) == []

    row = await auth.db.scalar(
        select(CampusPost)
        .where(CampusPost.id == uuid.UUID(post["id"]))
        .execution_options(populate_existing=True)
    )
    assert row is not None
    assert row.report_count == 3
    assert row.hidden_at is not None
    case = await auth.db.scalar(
        select(ModerationCase).where(ModerationCase.subject_id == uuid.UUID(post["id"]))
    )
    assert case is not None
    assert case.report_count == 3
    assert case.subject_user_id is not None


async def test_a_post_elsewhere_cannot_be_reported(auth: AuthHarness) -> None:
    await other_campus_student(auth)
    post = await post_photo(auth)
    await make_student(auth)
    assert (await report_post(auth, post["id"])).status_code == 404


async def test_only_the_author_deletes_and_the_photo_goes_with_it(auth: AuthHarness) -> None:
    author = await make_student(auth)
    post = await post_photo(auth)
    await make_student(auth)
    assert (await auth.client.delete(f"/v1/campus/posts/{post['id']}")).status_code == 404

    act_as(auth, author)
    assert (await auth.client.delete(f"/v1/campus/posts/{post['id']}")).status_code == 204
    assert await feed_ids(auth) == []
    asset = await auth.db.scalar(
        select(MediaAsset)
        .where(MediaAsset.id == uuid.UUID(post["photo"]["id"]))
        .execution_options(populate_existing=True)
    )
    assert asset is not None
    assert asset.status is MediaStatus.DELETED
    assert asset.purged_at is not None


async def _age(auth: AuthHarness, post_id: str) -> None:
    await auth.db.execute(
        update(CampusPost)
        .where(CampusPost.id == uuid.UUID(post_id))
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await auth.db.commit()


async def test_posts_last_a_day(auth: AuthHarness) -> None:
    await make_student(auth)
    old = await post_photo(auth)
    fresh = await post_photo(auth)
    await _age(auth, old["id"])
    assert await feed_ids(auth) == [fresh["id"]]

    assert await expire_posts(auth.db) == 1
    assert await auth.db.get(CampusPost, uuid.UUID(old["id"]), populate_existing=True) is None
    asset = await auth.db.get(MediaAsset, uuid.UUID(old["photo"]["id"]), populate_existing=True)
    assert asset is not None
    assert asset.status is MediaStatus.DELETED
    assert await feed_ids(auth) == [fresh["id"]]


async def test_an_open_case_keeps_an_expired_post_for_moderators(auth: AuthHarness) -> None:
    await make_student(auth)
    post = await post_photo(auth)
    await make_student(auth)
    assert (await report_post(auth, post["id"])).status_code == 204
    await _age(auth, post["id"])

    assert await expire_posts(auth.db) == 0
    await auth.db.execute(
        update(ModerationCase)
        .where(ModerationCase.subject_id == uuid.UUID(post["id"]))
        .values(status=CaseStatus.CLOSED)
    )
    await auth.db.commit()
    assert await expire_posts(auth.db) == 1


async def test_the_feed_pages_newest_first(auth: AuthHarness) -> None:
    await make_student(auth)
    posted = [(await post_photo(auth))["id"] for _ in range(3)]
    await make_student(auth)
    first = await feed(auth, limit=2)
    assert [p["id"] for p in first["posts"]] == posted[::-1][:2]
    assert first["nextCursor"]
    rest = await feed(auth, limit=2, cursor=first["nextCursor"])
    assert [p["id"] for p in rest["posts"]] == [posted[0]]
    assert rest["nextCursor"] is None

    broken = await auth.client.get("/v1/campus/feed", params={"cursor": "not-a-cursor"})
    assert broken.status_code == 400


async def test_reports_from_someone_whose_reports_keep_being_dismissed_dont_hide_posts(
    auth: AuthHarness,
) -> None:
    """SEC-031: any three reports hid any post, so three friends could silence
    anyone. A report still reaches the moderators either way; it just doesn't
    hide anything while its reporter's recent reports keep proving baseless."""
    await make_student(auth)
    post = await post_photo(auth)
    serial, second, third, fourth = [await make_student(auth) for _ in range(4)]
    bystander = await make_student(auth)
    for _ in range(2):
        auth.db.add(
            Report(
                reporter_id=serial.user_id,
                subject_type=ReportSubject.PROFILE,
                subject_id=uuid.uuid4(),
                subject_user_id=bystander.user_id,
                reason=ReportReason.HARASSMENT,
                status=ReportStatus.DISMISSED,
            )
        )
    await auth.db.commit()

    for reporter in (serial, second, third):
        act_as(auth, reporter)
        assert (await report_post(auth, post["id"])).status_code == 204
    act_as(auth, bystander)
    assert await feed_ids(auth) == [post["id"]]  # two reports count, not three

    act_as(auth, fourth)
    assert (await report_post(auth, post["id"])).status_code == 204
    act_as(auth, bystander)
    assert await feed_ids(auth) == []
