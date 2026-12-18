"""Duo's iTunes integration stays server-resolved and source-qualified."""

from __future__ import annotations

from collections.abc import Callable

import httpx

from app.modules.rooms import router as rooms_router
from app.modules.rooms import service
from app.modules.rooms.engine_client import MusicEngineClient, _preview_cache
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair, new_member

TRACK = {
    "source": "itunes",
    "id": "123456789",
    "title": "Server Title",
    "artist": "Server Artist",
    "artwork_url": "https://is1-ssl.mzstatic.com/image/thumb/cover.jpg",
    "preview_url": "https://audio-ssl.itunes.apple.com/preview.m4a",
    "link": "https://music.apple.com/us/album/song/123456789",
    "duration_sec": 300,
}


def install_engine(
    auth: AuthHarness, handler: Callable[[httpx.Request], httpx.Response]
) -> list[httpx.Request]:
    requests: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return handler(request)

    engine = MusicEngineClient(
        auth.app.state.settings,
        transport=httpx.MockTransport(record),
    )
    auth.app.dependency_overrides[rooms_router.get_music_engine_client] = lambda: engine
    return requests


def json_engine(_request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json=TRACK)


async def test_itunes_add_uses_engine_metadata_and_caps_duration(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    requests = install_engine(auth, json_engine)
    async with client_of(auth, pair.a) as alice:
        forged = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue",
            json={"source": "itunes", "id": TRACK["id"], "title": "Forged"},
        )
        assert forged.status_code == 422
        added = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue",
            json={"source": "itunes", "id": TRACK["id"]},
        )
    assert added.status_code == 201, added.text
    body = added.json()
    assert body["source"] == "itunes"
    assert body["sourceTrackId"] == TRACK["id"]
    assert body["trackId"] == f"itunes:{TRACK['id']}"
    assert body["track"]["title"] == TRACK["title"]
    assert body["track"]["artist"] == TRACK["artist"]
    assert body["track"]["durationMs"] == 30_000
    assert body["track"]["artworkUrl"] == TRACK["artwork_url"]
    assert "previewUrl" not in body
    assert requests[0].url.path == "/music/track"
    assert requests[0].headers["X-User"]


async def test_search_and_browse_require_members_and_browse_is_cached(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path + "?" + request.url.query.decode())
        if request.url.path == "/music/search":
            return httpx.Response(200, json={"results": [TRACK]})
        return httpx.Response(404)

    install_engine(auth, handler)
    service._browse_cache = None
    async with client_of(auth, pair.a) as alice:
        found = await alice.get(f"/v1/duos/{pair.duo_id}/music/search", params={"q": "night"})
        browse = await alice.get(f"/v1/duos/{pair.duo_id}/music/browse")
        again = await alice.get(f"/v1/duos/{pair.duo_id}/music/browse")
    assert found.status_code == 200
    assert found.json()["results"][0]["id"] == TRACK["id"]
    assert "previewUrl" not in found.json()["results"][0]
    assert browse.status_code == 200
    assert len(browse.json()["sections"]) == 4
    assert again.json() == browse.json()
    assert len(calls) == 5  # one search plus four sequential section searches
    assert calls[0].startswith("/music/search?q=night")

    stranger = await new_member(auth)
    async with client_of(auth, stranger) as outsider:
        denied = await outsider.get(f"/v1/duos/{pair.duo_id}/music/search", params={"q": "night"})
    assert denied.status_code == 404  # Duo membership is deliberately hidden.


async def test_engine_outage_is_503_for_search_browse_and_add(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    install_engine(auth, down)
    service._browse_cache = None
    async with client_of(auth, pair.a) as alice:
        search = await alice.get(f"/v1/duos/{pair.duo_id}/music/search", params={"q": "night"})
        browse = await alice.get(f"/v1/duos/{pair.duo_id}/music/browse")
        add = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue",
            json={"source": "itunes", "id": TRACK["id"]},
        )
        sample = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue", json={"trackId": "trk-chai-2am"}
        )
    assert [search.status_code, browse.status_code, add.status_code] == [503, 503, 503]
    assert search.json()["code"] == "music_engine_unavailable"
    assert browse.json()["code"] == "music_engine_unavailable"
    assert add.json()["code"] == "music_engine_unavailable"
    assert sample.status_code == 201


async def test_preview_url_is_only_returned_by_playback_and_never_stored(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    requests = install_engine(auth, json_engine)
    async with client_of(auth, pair.a) as alice:
        added = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue",
            json={"source": "itunes", "id": TRACK["id"]},
        )
        item_id = added.json()["id"]
        await alice.post(
            f"/v1/duos/{pair.duo_id}/media/music/commands",
            json={"action": "select", "itemId": item_id},
        )
        await alice.post(f"/v1/duos/{pair.duo_id}/media/music/commands", json={"action": "play"})
        resolved = await alice.get(f"/v1/duos/{pair.duo_id}/music/playback")
        cached = await alice.get(f"/v1/duos/{pair.duo_id}/music/playback")
        rooms = await alice.get(f"/v1/duos/{pair.duo_id}/rooms")
    assert resolved.status_code == 200, resolved.text
    assert resolved.json() == {
        "itemId": item_id,
        "previewUrl": TRACK["preview_url"],
        "durationMs": 30_000,
    }
    assert "previewUrl" not in rooms.text
    queue_item = rooms.json()["queue"][-1]
    assert "previewUrl" not in queue_item
    assert cached.json() == resolved.json()
    assert sum(request.url.path == "/music/track" for request in requests) == 2


async def test_preview_rejects_non_apple_host(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    _preview_cache.clear()

    def unsafe(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={**TRACK, "preview_url": "https://evil.example/audio.m4a"})

    install_engine(auth, unsafe)
    async with client_of(auth, pair.a) as alice:
        added = await alice.post(
            f"/v1/duos/{pair.duo_id}/music/queue",
            json={"source": "itunes", "id": TRACK["id"]},
        )
        await alice.post(
            f"/v1/duos/{pair.duo_id}/media/music/commands",
            json={"action": "select", "itemId": added.json()["id"]},
        )
        await alice.post(f"/v1/duos/{pair.duo_id}/media/music/commands", json={"action": "play"})
        resolved = await alice.get(f"/v1/duos/{pair.duo_id}/music/playback")
    assert resolved.status_code == 503
