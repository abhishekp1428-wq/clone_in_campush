"""Song search and streams for the Music Room: the Epidemic Sound proxy and its licence gate."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.errors import AppError
from app.modules.listen import provider
from tests.auth.conftest import AuthHarness, open_harness
from tests.auth.conftest import (
    auth as auth_fixture,
)
from tests.chat.conftest import client_of
from tests.conftest import deployed_overrides, make_settings
from tests.duos.conftest import matched_pair
from tests.profiles.conftest import new_email, verified_student

pytestmark = pytest.mark.integration

FAKE_EPIDEMIC_KEY = "epidemic_live_test_secret_never_expose_in_client_999"
TRACK_ID = "369bc4a2-4850-37a5-b5c0-dfa683ffa1c3"
SECOND_TRACK_ID = "e02d7910-2a01-32c2-8344-b4a50922c9fa"
auth = auth_fixture


def _epidemic_transport(calls: list[dict[str, Any]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(
            {
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "partner_user": request.headers.get("x-partner-user-id"),
            }
        )
        if request.url.path == "/v0/tracks/search":
            return httpx.Response(
                200,
                json={
                    "tracks": [
                        {
                            "id": TRACK_ID,
                            "title": "Into the Unknown",
                            "mainArtists": ["Jon Björk"],
                            "featuredArtists": [],
                            "length": 104,
                            "bpm": 92,
                            "isPreviewOnly": True,
                            "genres": [{"id": "adventure", "name": "Adventure"}],
                            "images": {
                                "M": "https://cdn.epidemicsound.com/cover-m.jpg",
                            },
                        },
                        {
                            "id": SECOND_TRACK_ID,
                            "title": "Lonely Guitarist",
                            "mainArtists": ["Bireli Snow"],
                            "featuredArtists": [],
                            "length": 62,
                            "bpm": 120,
                            "isPreviewOnly": True,
                            "genres": [{"id": "blues", "name": "Modern Blues"}],
                            "images": {
                                "S": "https://cdn.epidemicsound.com/cover-s.jpg",
                            },
                        },
                    ]
                },
            )
        if request.url.path == f"/v0/tracks/{TRACK_ID}/stream":
            return httpx.Response(
                200,
                json={
                    "url": "https://pdn.epidemicsound.com/hls/test/stream.m3u8?Signature=abc",
                    "expires": "2027-01-01T00:00:00Z",
                },
            )
        return httpx.Response(404, json={"message": "not found"})

    return httpx.MockTransport(handler)


@pytest.fixture
def patched_epidemic(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(provider, "DEFAULT_TRANSPORT", _epidemic_transport(calls))
    return calls


def test_deployed_environment_refuses_unlicensed_public_streaming() -> None:
    cfg = make_settings(
        **deployed_overrides("production"),
        epidemic_sound_api_key=FAKE_EPIDEMIC_KEY,
    )
    with pytest.raises(AppError) as exc_info:
        provider.ensure_music_allowed(cfg)
    assert exc_info.value.status == 403
    assert exc_info.value.code == "music_license_required"


async def test_missing_api_key_returns_503_without_fake_tracks(auth: AuthHarness) -> None:
    await verified_student(auth, new_email())
    res = await auth.client.get("/v1/listen/tracks/search", params={"q": "chill"})
    assert res.status_code == 503
    assert res.json()["code"] == "music_not_configured"


async def test_solo_search_and_stream_keep_secret_backend_only(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for harness in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        user_id = (await verified_student(harness, new_email()))["user"]["id"]

        search = await harness.client.get("/v1/listen/tracks/search", params={"q": "lofi"})
        assert search.status_code == 200
        body = search.json()
        assert body["localPrototypeOnly"] is True
        assert len(body["tracks"]) == 2
        assert body["tracks"][0]["title"] == "Into the Unknown"
        assert body["tracks"][0]["artist"] == "Jon Björk"
        assert body["tracks"][0]["artworkUrl"] == "https://cdn.epidemicsound.com/cover-m.jpg"
        assert body["tracks"][0]["durationMs"] == 104000
        assert FAKE_EPIDEMIC_KEY not in json.dumps(body)

        # Second identical search hits Valkey cache instead of spending API quota.
        search2 = await harness.client.get("/v1/listen/tracks/search", params={"q": "lofi"})
        assert search2.status_code == 200
        assert len(patched_epidemic) == 1
        assert patched_epidemic[0]["auth"] == f"Bearer {FAKE_EPIDEMIC_KEY}"
        assert patched_epidemic[0]["partner_user"] == str(user_id)

        stream1 = await harness.client.get(f"/v1/listen/tracks/{TRACK_ID}/stream")
        assert stream1.status_code == 200
        sbody = stream1.json()
        assert sbody["url"].startswith("https://pdn.epidemicsound.com/hls/")
        assert FAKE_EPIDEMIC_KEY not in json.dumps(sbody)

        # Stream preview URL is also cached so listeners share 1 stream call.
        stream2 = await harness.client.get(f"/v1/listen/tracks/{TRACK_ID}/stream")
        assert stream2.status_code == 200
        assert len(patched_epidemic) == 2


async def test_a_crafted_track_id_never_reaches_the_provider(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for harness in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        await verified_student(harness, new_email())
        for crafted in ("..%2Fusers", "a%3Fb%3Dc", "x" * 65):
            res = await harness.client.get(f"/v1/listen/tracks/{crafted}/stream")
            assert res.status_code in (404, 422), crafted
        assert patched_epidemic == []


async def test_a_found_song_joins_the_music_room_queue_with_its_details(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for harness in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        pair = await matched_pair(harness)
        async with client_of(harness, pair.a) as alice:
            queue = f"/v1/duos/{pair.duo_id}/music/queue"
            # Not searched for: there's nothing to queue it from.
            unseen = await alice.post(queue, json={"trackId": f"es:{SECOND_TRACK_ID}"})
            assert unseen.status_code == 422
            await alice.get("/v1/listen/tracks/search", params={"q": "lofi"})
            added = await alice.post(queue, json={"trackId": f"es:{TRACK_ID}"})
            assert added.status_code == 201, added.text
            assert added.json()["track"] == {
                "title": "Into the Unknown",
                "artist": "Jon Björk",
                "durationMs": 104000,
            }
            reacted = await alice.put(
                f"/v1/duos/{pair.duo_id}/music/reactions/es:{TRACK_ID}", json={"emoji": "🔥"}
            )
            assert reacted.status_code == 200, reacted.text
