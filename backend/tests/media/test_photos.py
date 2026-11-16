"""Profile photos: order and main photo, removal, the 2 to 6 rule, who sees them,
and the signed URLs they are served from."""

from __future__ import annotations

import uuid
from urllib.parse import parse_qs, urlsplit

import httpx
from sqlalchemy import select

from app.db.enums import MediaStatus
from app.db.models import MediaAsset
from tests.auth.conftest import AuthHarness
from tests.media.helpers import (
    authorize,
    profile_photo_ids,
    ready_photo,
    set_photos,
    upload,
)
from tests.profiles.conftest import complete, verified_student


async def photos(harness: AuthHarness, count: int) -> list[str]:
    return [(await ready_photo(harness))["id"] for _ in range(count)]


async def test_a_new_student_has_no_photos(auth: AuthHarness) -> None:
    await verified_student(auth)
    response = await auth.client.get("/v1/profile/me/photos")
    assert response.status_code == 200
    assert response.json() == {"photos": [], "minimum": 2, "maximum": 6}


async def test_order_and_main_photo(auth: AuthHarness) -> None:
    await verified_student(auth)
    a, b, c = await photos(auth, 3)
    response = await set_photos(auth, [a, b, c])
    assert response.status_code == 200
    assert [p["id"] for p in response.json()["photos"]] == [a, b, c]

    # The first photo is the main one: making c main is moving it first.
    assert (await set_photos(auth, [c, a, b])).status_code == 200
    assert await profile_photo_ids(auth) == [c, a, b]
    assert (await set_photos(auth, [a, c, b])).status_code == 200  # reorder
    assert await profile_photo_ids(auth) == [a, c, b]


async def test_photos_left_out_are_deleted(auth: AuthHarness) -> None:
    await verified_student(auth)
    a, b, c = await photos(auth, 3)
    listed = (await set_photos(auth, [a, b, c])).json()["photos"]
    c_url = listed[2]["url"]
    assert (await set_photos(auth, [b, a])).status_code == 200
    assert await profile_photo_ids(auth) == [b, a]
    assert (await auth.client.get(f"/v1/media/{c}")).status_code == 404
    async with httpx.AsyncClient() as browser:
        assert (await browser.get(c_url)).status_code == 404  # gone from the store
    stored = await auth.db.get(MediaAsset, uuid.UUID(c))
    assert stored is not None
    assert stored.status is MediaStatus.DELETED
    assert stored.purged_at is not None


async def test_replacing_a_photo(auth: AuthHarness) -> None:
    await verified_student(auth)
    a, b = await photos(auth, 2)
    assert (await set_photos(auth, [a, b])).status_code == 200
    (replacement,) = await photos(auth, 1)
    assert (await set_photos(auth, [a, replacement])).status_code == 200
    assert await profile_photo_ids(auth) == [a, replacement]
    assert (await auth.client.get(f"/v1/media/{b}")).status_code == 404


async def test_photo_rules(auth: AuthHarness) -> None:
    await verified_student(auth)
    ready = await photos(auth, 6)
    processing = (await upload(auth))["id"]
    pending = (await authorize(auth, 1000)).json()["asset"]["id"]

    cases = [
        ([ready[0], ready[0]], "photos_duplicate"),
        ([ready[0], processing], "photo_not_ready"),
        ([ready[0], pending], "photo_not_ready"),
        ([ready[0], str(uuid.uuid4())], "photo_not_found"),
    ]
    for ids, code in cases:
        response = await set_photos(auth, ids)
        assert response.status_code == 422, ids
        assert response.json()["code"] == code
    too_many = await set_photos(auth, [*ready, ready[0]])
    assert too_many.status_code == 422
    assert (await set_photos(auth, ready)).status_code == 200  # six is the maximum
    assert await profile_photo_ids(auth) == ready
    assert (await set_photos(auth, [])).status_code == 200  # before onboarding: any number
    malformed = await auth.client.put("/v1/profile/me/photos", json={"assetIds": ["x"]})
    assert malformed.status_code == 422


async def test_onboarding_needs_two_photos(auth: AuthHarness) -> None:
    await verified_student(auth)
    for count in (0, 1):
        status, body = await complete(auth, photos=count)
        assert status == 422
        assert body["fields"]["photos"] == "Add at least 2 photos."
    status, profile = await complete(auth, photos=2)
    assert status == 201
    assert len(profile["photos"]) == 2
    assert profile["photos"][0]["id"] == (await profile_photo_ids(auth))[0]


async def test_a_finished_profile_keeps_two_photos(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, profile = await complete(auth, photos=3)
    assert status == 201
    three = await profile_photo_ids(auth)
    with_three = profile["completeness"]

    assert (await auth.client.delete(f"/v1/media/{three[0]}")).status_code == 204
    two = await profile_photo_ids(auth)
    assert two == three[1:]  # the next photo became the main one
    own = (await auth.client.get("/v1/profile/me")).json()
    assert own["completeness"] == with_three - 5
    assert [p["id"] for p in own["photos"]] == two

    at_minimum = await set_photos(auth, two[:1])
    assert at_minimum.status_code == 422
    assert at_minimum.json()["code"] == "photos_minimum"
    deleting = await auth.client.delete(f"/v1/media/{two[0]}")
    assert deleting.status_code == 422
    assert await profile_photo_ids(auth) == two


async def test_deleting_an_unused_upload(auth: AuthHarness) -> None:
    await verified_student(auth)
    pending = (await authorize(auth, 1000)).json()["asset"]["id"]
    ready = (await ready_photo(auth))["id"]
    for asset_id in (pending, ready):
        assert (await auth.client.delete(f"/v1/media/{asset_id}")).status_code == 204
        assert (await auth.client.get(f"/v1/media/{asset_id}")).status_code == 404
        assert (await auth.client.delete(f"/v1/media/{asset_id}")).status_code == 404


async def test_other_students_see_only_processed_profile_photos(auth: AuthHarness) -> None:
    await verified_student(auth)
    await complete(auth, username="photogenic", photos=2)
    await upload(auth)  # still processing: not on the profile, not visible
    owner_photos = await profile_photo_ids(auth)
    auth.client.cookies.clear()
    await verified_student(auth)
    public = (await auth.client.get("/v1/profiles/photogenic")).json()
    assert [p["id"] for p in public["photos"]] == owner_photos
    # A video arrives in this same shape, so both of its fields are always
    # present and null on a profile photo, which can never be one.
    assert set(public["photos"][0]) == {
        "id",
        "url",
        "thumbnailUrl",
        "width",
        "height",
        "videoUrl",
        "durationMs",
    }
    assert public["photos"][0]["videoUrl"] is None


async def test_viewing_urls_are_signed_short_lived_and_reused(auth: AuthHarness) -> None:
    await verified_student(auth)
    a, b = await photos(auth, 2)
    first = (await set_photos(auth, [a, b])).json()["photos"][0]
    again = (await auth.client.get("/v1/profile/me/photos")).json()["photos"][0]
    # The same URL for a while, so browsers can cache the image.
    assert again["url"] == first["url"]
    query = parse_qs(urlsplit(first["url"]).query)
    assert query["X-Amz-Expires"] == ["3600"]
    assert "X-Amz-Signature" in query
    assert "/media/" in urlsplit(first["url"]).path  # the processed copy, never an upload
    tampered = first["url"].replace("large.jpg", "small.jpg")
    async with httpx.AsyncClient() as browser:
        assert (await browser.get(first["url"])).status_code == 200
        assert (await browser.get(tampered)).status_code == 403
        bare = first["url"].split("?")[0]
        assert (await browser.get(bare)).status_code == 403  # the bucket is private


async def test_object_keys_never_reach_other_clients(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    a, b = await photos(auth, 2)
    body = (await set_photos(auth, [a, b])).text
    stored = await auth.db.scalars(select(MediaAsset).where(MediaAsset.id == uuid.UUID(a)))
    asset = stored.one()
    assert asset.original_key not in body
    assert student["user"]["id"] not in body  # URLs name the photo, not its owner
