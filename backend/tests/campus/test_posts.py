"""Campus posts: who sees them, posting, likes, reports, deleting and expiry."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import select, update

from app.core.rate_limit import Limit
from app.db.enums import CaseStatus, MediaStatus, ReportReason, ReportStatus, ReportSubject
from app.db.models import CampusPost, MediaAsset, ModerationCase, Report
from app.modules.campus import router as campus_router
from app.modules.campus.music_client import MusicEngineClient
from app.modules.campus.service import POST_LIFETIME, expire_posts
from app.modules.likes import admin as plan_admin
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
from tests.profiles.conftest import new_email, verified_student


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


async def test_post_song_metadata_comes_from_server_cache(auth: AuthHarness) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    response = await auth.client.post(
        "/v1/campus/posts",
        json={
            "mediaAssetId": asset_id,
            "caption": "",
            "song": {"source": "itunes", "id": "1789012345"},
        },
    )
    assert response.status_code == 201, response.text
    post = response.json()
    assert post["song"] == {
        "source": "itunes",
        "id": "1789012345",
        "title": "Window Seat",
        "artist": "Mira Vale",
        "artworkUrl": None,
        "link": "https://music.apple.com/us/song/window-seat/1789012345",
    }
    # Client-supplied title/artist are rejected, never saved as public text.
    forged = await auth.client.post(
        "/v1/campus/posts",
        json={
            "mediaAssetId": await campus_photo(auth),
            "song": {"source": "itunes", "id": "1789012345", "title": "Forged", "artist": "Name"},
        },
    )
    assert forged.status_code == 422


async def test_song_search_exposes_only_safe_temporary_apple_previews(auth: AuthHarness) -> None:
    await make_student(auth)
    tracks: list[dict[str, Any]] = [
        {
            "source": "itunes",
            "id": "1789012345",
            "title": "Window Seat",
            "artist": "Mira Vale",
            "artwork_url": None,
            "preview_url": "https://audio-ssl.itunes.apple.com/preview.m4a",
            "link": "https://music.apple.com/us/song/window-seat/1789012345",
            "duration_sec": 30,
        },
        {
            "source": "youtube",
            "id": "Z9q7k2LmP4x",
            "title": "Window Seat Video",
            "artist": "Mira Vale",
            "artwork_url": None,
            "preview_url": "https://attacker.example/preview.mp3",
            "link": "https://www.youtube.com/watch?v=Z9q7k2LmP4x",
        },
        {
            "source": "itunes",
            "id": "1789012346",
            "title": "Forged Preview Host",
            "artist": "Mira Vale",
            "artwork_url": None,
            "preview_url": "https://attacker.example/preview.mp3",
            "link": "https://music.apple.com/us/song/forged/1789012346",
            "duration_sec": 30,
        },
    ]
    auth.app.dependency_overrides[campus_router.get_music_engine_client] = lambda: (
        MusicEngineClient(
            auth.app.state.settings.model_copy(
                update={"music_engine_url": "http://music-engine.test"}
            ),
            transport=httpx.MockTransport(
                lambda request: httpx.Response(
                    200,
                    json=(
                        {"results": tracks} if request.url.path == "/music/search" else tracks[0]
                    ),
                )
            ),
        )
    )

    response = await auth.client.get("/v1/campus/music/search", params={"q": "window seat"})
    assert response.status_code == 200, response.text
    songs: list[dict[str, Any]] = response.json()["songs"]
    assert songs[0]["previewUrl"] == tracks[0]["preview_url"]
    assert len(songs) == 2
    assert all(song["source"] == "itunes" for song in songs)
    assert songs[1]["previewUrl"] is None

    created = await auth.client.post(
        "/v1/campus/posts",
        json={
            "mediaAssetId": await campus_photo(auth),
            "song": {"source": "itunes", "id": "1789012345"},
        },
    )
    assert created.status_code == 201, created.text
    assert "previewUrl" not in created.json()["song"]
    row = await auth.db.get(CampusPost, uuid.UUID(created.json()["id"]))
    assert row is not None
    assert not hasattr(row, "music_preview_url")


async def test_post_without_song_keeps_song_fields_empty(auth: AuthHarness) -> None:
    await make_student(auth)
    post = await post_photo(auth)
    assert post["song"] is None
    row = await auth.db.get(CampusPost, uuid.UUID(post["id"]))
    assert row is not None
    assert row.music_source is None
    assert row.music_id is None
    assert row.music_title is None
    assert row.music_artist is None
    assert row.music_start_sec is None


async def test_legacy_youtube_post_keeps_cached_metadata_without_playback(
    auth: AuthHarness,
) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    response = await auth.client.post(
        "/v1/campus/posts",
        json={"mediaAssetId": asset_id},
    )
    assert response.status_code == 201, response.text
    row = await auth.db.get(CampusPost, uuid.UUID(response.json()["id"]))
    assert row is not None
    row.music_source = "youtube"
    row.music_id = "Z9q7k2LmP4x"
    row.music_title = "Blue Skies"
    row.music_artist = "Paper Planes"
    row.music_link = "https://www.youtube.com/watch?v=Z9q7k2LmP4x"
    row.music_start_sec = 4200
    await auth.db.commit()

    post = (await auth.client.get("/v1/campus/feed")).json()["posts"][0]
    assert post["id"] == str(row.id)
    assert post["song"] == {
        "source": "youtube",
        "id": "Z9q7k2LmP4x",
        "title": "Blue Skies",
        "artist": "Paper Planes",
        "artworkUrl": None,
        "link": "https://www.youtube.com/watch?v=Z9q7k2LmP4x",
    }
    assert not hasattr(row, "music_preview_url")
    playback = await auth.client.get(f"/v1/campus/music/{row.id}/playback")
    assert playback.status_code == 404
    assert playback.json()["code"] == "post_not_found"


async def test_music_playback_requires_a_visible_post(auth: AuthHarness) -> None:
    author = await make_student(auth)
    asset_id = await campus_photo(auth)
    created = await auth.client.post(
        "/v1/campus/posts",
        json={"mediaAssetId": asset_id, "song": {"source": "itunes", "id": "1789012345"}},
    )
    assert created.status_code == 201, created.text
    post = created.json()
    # The author can get a freshly resolved iTunes preview.
    playback = await auth.client.get(f"/v1/campus/music/{post['id']}/playback")
    assert playback.status_code == 200, playback.text
    assert playback.json() == {
        "source": "itunes",
        "previewUrl": "https://example.test/window-seat.mp3",
    }

    viewer = await other_campus_student(auth)
    act_as(auth, viewer)
    hidden = await auth.client.get(f"/v1/campus/music/{post['id']}/playback")
    assert hidden.status_code == 404
    assert hidden.json()["code"] == "post_not_found"
    act_as(auth, author)


async def test_campus_music_search_returns_503_when_engine_is_down(auth: AuthHarness) -> None:
    await make_student(auth)
    auth.app.dependency_overrides[campus_router.get_music_engine_client] = lambda: (
        MusicEngineClient(
            auth.app.state.settings.model_copy(
                update={"music_engine_url": "http://music-engine.test"}
            ),
            transport=httpx.MockTransport(lambda _request: httpx.Response(502)),
        )
    )
    response = await auth.client.get("/v1/campus/music/search", params={"q": "campus"})
    assert response.status_code == 503
    assert response.json()["code"] == "music_engine_unavailable"


async def test_campus_music_search_is_rate_limited_per_user(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    await make_student(auth)
    monkeypatch.setattr(campus_router, "MUSIC_SEARCH_LIMIT", Limit("campus_music_test", 0, 60))
    response = await auth.client.get("/v1/campus/music/search", params={"q": "campus"})
    assert response.status_code == 429
    assert response.json()["code"] == "rate_limited"
    assert int(response.headers["Retry-After"]) > 0


@pytest.mark.parametrize(
    ("source", "song_id"),
    [("spotify", "1789012345"), ("itunes", "not-a-number"), ("youtube", "Z9q7k2LmP4x")],
)
async def test_invalid_post_song_source_or_id_is_refused(
    auth: AuthHarness, source: str, song_id: str
) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    response = await auth.client.post(
        "/v1/campus/posts",
        json={"mediaAssetId": asset_id, "song": {"source": source, "id": song_id}},
    )
    assert response.status_code == 422, response.text


async def test_captions_are_limited(auth: AuthHarness) -> None:
    await make_student(auth)
    asset_id = await campus_photo(auth)
    response = await auth.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": "x" * 221}
    )
    assert response.status_code == 422


@pytest.mark.parametrize("paid", [False, True], ids=["free", "paid"])
@pytest.mark.parametrize(
    ("caption", "title"),
    [
        ("call me 98765 43210", "Phone numbers can't go in a Campus post."),
        ("dm @rahul_99", "Usernames can't go in a Campus post."),
        ("see rahul.com", "Links can't go in a Campus post."),
        ("insta rahul99", "Other apps can't go in a Campus post."),
    ],
)
async def test_a_caption_cant_carry_contact_details_on_any_plan(
    auth: AuthHarness, paid: bool, caption: str, title: str
) -> None:
    """The whole campus reads a caption, so every plan is read, as a profile is."""
    email = new_email()
    await make_student(auth, email=email)
    if paid:
        await plan_admin.grant(auth.db, email=email, plan_id="crush_weekly", days=7, note=None)
        await auth.db.commit()
    asset_id = await campus_photo(auth)
    refused = await auth.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": caption}
    )
    assert refused.status_code == 422, refused.text
    body = refused.json()
    assert body["code"] == "contact_details_refused"
    assert (body["title"], body["detail"]) == (title, "Take that out and try again.")
    assert body["fields"] == {"caption": "contact_details"}
    assert "plan" not in body["title"].lower() + body["detail"].lower()

    # Nothing was posted and the photo is still free to use.
    assert await feed_ids(auth) == []
    posted = await auth.client.post(
        "/v1/campus/posts", json={"mediaAssetId": asset_id, "caption": "Golden hour"}
    )
    assert posted.status_code == 201, posted.text


@pytest.mark.parametrize(
    "caption",
    ["Fest day 12 of 2026, see you at 6 pm", "Hostel 4, room 212 had chai", "Fresher's 2.0 \u2728"],
)
async def test_an_ordinary_caption_with_numbers_is_accepted(
    auth: AuthHarness, caption: str
) -> None:
    await make_student(auth)
    post = await post_photo(auth, caption=caption)
    assert post["caption"] == caption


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
