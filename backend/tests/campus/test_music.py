"""Music a Campus post can be set to.

The catalogue is operator-filled, and empty until somebody licenses something
into it. That is the honest default: an app that offers a music button with
nothing behind it is worse than one that offers no music button.

What is carefully *not* here is Spotify. Their developer policy forbids
synchronising their recordings with video or slideshows, which is exactly what
setting a photo to music is; the shape of this is a provider slot so a licence
built for user content can fill it later.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.db.models import MusicTrack
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import campus_photo, make_student

pytestmark = pytest.mark.integration


async def _track(auth: AuthHarness, **overrides: Any) -> MusicTrack:
    track = MusicTrack(
        title=overrides.get("title", "Evening on the Ghats"),
        artist=overrides.get("artist", "Public Domain Ensemble"),
        object_key=overrides.get("object_key", "music/evening.m4a"),
        duration_ms=overrides.get("duration_ms", 30_000),
        licence=overrides.get("licence", "CC0"),
        is_active=overrides.get("is_active", True),
    )
    auth.db.add(track)
    await auth.db.commit()
    return track


async def _post(auth: AuthHarness, **body: Any) -> Any:
    asset_id = await campus_photo(auth)
    return await auth.client.post("/v1/campus/posts", json={"mediaAssetId": asset_id, **body})


async def test_an_empty_catalogue_offers_nothing(auth: AuthHarness) -> None:
    await make_student(auth)
    listed = await auth.client.get("/v1/campus/music")
    assert listed.status_code == 200, listed.text
    assert listed.json()["tracks"] == []


async def test_the_catalogue_lists_what_an_operator_licensed(auth: AuthHarness) -> None:
    await make_student(auth)
    await _track(auth)
    [listed] = (await auth.client.get("/v1/campus/music")).json()["tracks"]
    assert listed["title"] == "Evening on the Ghats"
    assert listed["artist"] == "Public Domain Ensemble"
    assert listed["durationMs"] == 30_000
    assert listed["url"]  # signed, like a photo's


async def test_a_retired_track_leaves_the_catalogue(auth: AuthHarness) -> None:
    await make_student(auth)
    await _track(auth, is_active=False)
    assert (await auth.client.get("/v1/campus/music")).json()["tracks"] == []


async def test_a_post_can_be_set_to_music(auth: AuthHarness) -> None:
    await make_student(auth)
    track = await _track(auth)
    posted = await _post(auth, musicTrackId=str(track.id), musicStartMs=5_000)
    assert posted.status_code == 201, posted.text
    music = posted.json()["music"]
    assert (music["title"], music["startMs"]) == ("Evening on the Ghats", 5_000)

    # And everyone on campus hears it where the author started it.
    [seen] = (await auth.client.get("/v1/campus/feed")).json()["posts"]
    assert seen["music"]["startMs"] == 5_000


async def test_a_post_without_music_says_so(auth: AuthHarness) -> None:
    await make_student(auth)
    posted = await _post(auth)
    assert posted.status_code == 201, posted.text
    assert posted.json()["music"] is None


async def test_music_that_is_gone_is_refused(auth: AuthHarness) -> None:
    await make_student(auth)
    track = await _track(auth, is_active=False)
    refused = await _post(auth, musicTrackId=str(track.id))
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "music_not_found"


async def test_a_start_past_the_end_is_refused(auth: AuthHarness) -> None:
    """Silence reads as the feature being broken, not as a choice."""
    await make_student(auth)
    track = await _track(auth, duration_ms=30_000)
    refused = await _post(auth, musicTrackId=str(track.id), musicStartMs=30_000)
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "music_start_invalid"
