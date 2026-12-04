"""Profile photos against the live check's face. The faces are public-domain
paintings from Wikimedia Commons (Leonardo's Mona Lisa, and Van Gogh's 1887
self-portrait as "someone else"), never a real person's photo.
"""

from __future__ import annotations

import io
import uuid
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy import select

from app.db.enums import MediaStatus, NotificationKind
from app.db.models import FaceReference, MediaAsset, Notification, ProfilePhoto
from app.modules.faces import references
from app.modules.faces.matcher import SFaceMatcher, Verdict
from tests.auth.conftest import AuthHarness
from tests.media.helpers import asset_state, photo_bytes, processor, ready_photo, upload
from tests.profiles.conftest import verified_student

FIXTURES = Path(__file__).with_name("fixtures")
MONA_LISA = (FIXTURES / "painting.jpg").read_bytes()
VAN_GOGH = (FIXTURES / "painting2.jpg").read_bytes()


def _another_photo_of(photo: bytes) -> bytes:
    """The same face, cropped differently, smaller and more compressed."""
    with Image.open(io.BytesIO(photo)) as opened:
        picture = opened.convert("RGB")
    width, height = picture.size
    cropped = picture.crop((width // 10, height // 12, width * 9 // 10, height))
    out = io.BytesIO()
    cropped.resize((cropped.width * 3 // 4, cropped.height * 3 // 4)).save(out, "JPEG", quality=70)
    return out.getvalue()


def _side_by_side(left: bytes, right: bytes) -> bytes:
    a, b = (Image.open(io.BytesIO(photo)).convert("RGB") for photo in (left, right))
    height = max(a.height, b.height)
    joined = Image.new("RGB", (a.width + b.width, height), "white")
    joined.paste(a, (0, 0))
    joined.paste(b, (a.width, 0))
    out = io.BytesIO()
    joined.save(out, "JPEG", quality=90)
    return out.getvalue()


@pytest.fixture(scope="module")
def matcher() -> SFaceMatcher:
    return SFaceMatcher(0.363)


class TestMatcher:
    def test_a_reference_is_made_from_one_clear_face(self, matcher: SFaceMatcher) -> None:
        reference = matcher.reference(MONA_LISA)
        assert reference is not None
        assert len(reference) == 128 * 4  # 128 numbers, not a picture

    def test_no_reference_without_a_face_or_with_two(self, matcher: SFaceMatcher) -> None:
        assert matcher.reference(photo_bytes()) is None
        assert matcher.reference(_side_by_side(MONA_LISA, VAN_GOGH)) is None
        assert matcher.reference(b"not a photo") is None

    def test_the_same_face_matches_and_another_does_not(self, matcher: SFaceMatcher) -> None:
        reference = matcher.reference(MONA_LISA)
        assert reference is not None
        assert matcher.compare(_another_photo_of(MONA_LISA), reference).verdict is Verdict.MATCH
        assert matcher.compare(VAN_GOGH, reference).verdict is Verdict.NOT_YOU
        assert matcher.compare(photo_bytes(), reference).verdict is Verdict.NO_FACE

    def test_a_group_photo_matches_when_one_face_is_theirs(self, matcher: SFaceMatcher) -> None:
        reference = matcher.reference(MONA_LISA)
        assert reference is not None
        group = _side_by_side(VAN_GOGH, MONA_LISA)
        assert matcher.compare(group, reference).verdict is Verdict.MATCH


async def _with_reference(auth: AuthHarness, matcher: SFaceMatcher) -> uuid.UUID:
    student = await verified_student(auth)
    user_id = uuid.UUID(student["user"]["id"])
    reference = matcher.reference(MONA_LISA)
    assert reference is not None
    await references.save(auth.db, auth.app.state.field_cipher, user_id, reference, matcher.name)
    await auth.db.commit()
    processor(auth).faces = matcher
    return user_id


async def test_profile_photos_must_be_the_student(auth: AuthHarness, matcher: SFaceMatcher) -> None:
    await _with_reference(auth, matcher)
    mine = await ready_photo(auth, _another_photo_of(MONA_LISA))
    assert mine["status"] == "ready"

    someone_else = await upload(auth, VAN_GOGH)
    await processor(auth).drain()
    refused = await asset_state(auth, someone_else["id"])
    assert refused["status"] == "rejected"
    assert refused["failureCode"] == "not_you"

    # A view with nobody in it is fine, just not first.
    view = await ready_photo(auth, photo_bytes(color=(30, 160, 90)))
    assert view["status"] == "ready"
    first = await auth.client.put("/v1/profile/me/photos", json={"assetIds": [view["id"]]})
    assert first.status_code == 422
    assert first.json()["code"] == "main_photo_face"
    ordered = await auth.client.put(
        "/v1/profile/me/photos", json={"assetIds": [mine["id"], view["id"]]}
    )
    assert ordered.status_code == 200, ordered.text


async def test_the_reference_is_stored_encrypted(auth: AuthHarness, matcher: SFaceMatcher) -> None:
    user_id = await _with_reference(auth, matcher)
    stored = await auth.db.get(FaceReference, user_id)
    assert stored is not None
    reference = matcher.reference(MONA_LISA)
    assert reference is not None
    assert reference not in stored.reference
    assert await references.load(auth.db, auth.app.state.field_cipher, user_id) == reference


async def test_photos_already_on_a_profile_are_checked_against_a_new_reference(
    auth: AuthHarness, matcher: SFaceMatcher
) -> None:
    student = await verified_student(auth)
    user_id = uuid.UUID(student["user"]["id"])
    # Put up before any reference existed (the 2026-12 reset): nothing to compare with.
    mine = await ready_photo(auth, _another_photo_of(MONA_LISA))
    theirs = await ready_photo(auth, VAN_GOGH)
    view = await ready_photo(auth, photo_bytes(color=(10, 80, 200)))
    placed = await auth.client.put(
        "/v1/profile/me/photos", json={"assetIds": [theirs["id"], mine["id"], view["id"]]}
    )
    assert placed.status_code == 200, placed.text

    reference = matcher.reference(MONA_LISA)
    assert reference is not None
    await references.save(auth.db, auth.app.state.field_cipher, user_id, reference, matcher.name)
    await auth.db.commit()
    removed = await references.recheck_profile(
        auth.app.state.db,
        auth.app.state.media_storage,
        auth.app.state.field_cipher,
        matcher,
        user_id,
    )
    assert removed == 1

    auth.db.expire_all()
    left = (
        await auth.db.scalars(
            select(ProfilePhoto.media_asset_id)
            .where(ProfilePhoto.user_id == user_id)
            .order_by(ProfilePhoto.position)
        )
    ).all()
    # Theirs is gone; the student's own photo moved up to first.
    assert [str(asset_id) for asset_id in left] == [mine["id"], view["id"]]
    gone = await auth.db.get(MediaAsset, uuid.UUID(theirs["id"]))
    assert gone is not None
    assert gone.status is MediaStatus.DELETED
    told = await auth.db.scalar(
        select(Notification).where(
            Notification.user_id == user_id, Notification.kind == NotificationKind.PROFILE
        )
    )
    assert told is not None
