"""The Campus Music Engine adapter never reaches the public network in tests."""

from __future__ import annotations

import httpx
import pytest
from pydantic import SecretStr

from app.core.errors import AppError
from app.modules.campus.music_client import MusicEngineClient
from tests.conftest import make_settings


def engine_track(source: str = "itunes", song_id: str = "42") -> dict[str, object]:
    return {
        "source": source,
        "id": song_id,
        "title": "Window Seat",
        "artist": "Mira Vale",
        "artwork_url": "https://images.example.test/cover.jpg",
        "preview_url": "https://audio.example.test/preview.m4a" if source == "itunes" else None,
        "link": "https://music.apple.com/song/42"
        if source == "itunes"
        else f"https://youtube.com/watch?v={song_id}",
        "duration_sec": 30 if source == "itunes" else None,
    }


async def test_search_uses_engine_auth_and_maps_engine_results() -> None:
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"results": [engine_track()]})

    settings = make_settings(
        music_engine_url="http://music-engine.test",
        music_engine_key=SecretStr("server-only-test-key"),
    )
    client = MusicEngineClient(settings, transport=httpx.MockTransport(respond))
    songs = await client.search("window seat", user_id="student-123")

    assert len(songs) == 1
    assert songs[0].title == "Window Seat"
    assert songs[0].preview_url == "https://audio.example.test/preview.m4a"
    request = requests[0]
    assert request.url.path == "/music/search"
    assert request.url.params["q"] == "window seat"
    assert request.headers["x-user"] == "student-123"
    assert request.headers["authorization"] == "Bearer server-only-test-key"


async def test_search_drops_non_itunes_results() -> None:
    client = MusicEngineClient(
        make_settings(music_engine_url="http://music-engine.test"),
        transport=httpx.MockTransport(
            lambda _request: httpx.Response(
                200,
                json={"results": [engine_track(), engine_track("youtube", "Z9q7k2LmP4x")]},
            )
        ),
    )

    songs = await client.search("window", user_id="student-123")

    assert [song.source for song in songs] == ["itunes"]


async def test_itunes_resolve_uses_engine_track_lookup_not_search() -> None:
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=engine_track("itunes", "1717140552"))

    client = MusicEngineClient(
        make_settings(music_engine_url="http://music-engine.test"),
        transport=httpx.MockTransport(respond),
    )
    song = await client.resolve("itunes", "1717140552", user_id="student-123")

    assert song.id == "1717140552"
    assert len(requests) == 1
    assert requests[0].url.path == "/music/track"
    assert dict(requests[0].url.params) == {"source": "itunes", "id": "1717140552"}
    assert all(request.url.path != "/music/search" for request in requests)


async def test_itunes_resolve_maps_engine_404_to_music_track_not_found() -> None:
    client = MusicEngineClient(
        make_settings(music_engine_url="http://music-engine.test"),
        transport=httpx.MockTransport(lambda _request: httpx.Response(404)),
    )

    with pytest.raises(AppError) as caught:
        await client.resolve("itunes", "1717140552", user_id="student-123")

    assert caught.value.status == 422
    assert caught.value.code == "music_track_not_found"


async def test_itunes_resolve_keeps_engine_down_as_503() -> None:
    def offline(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Music Engine is offline")

    client = MusicEngineClient(
        make_settings(music_engine_url="http://music-engine.test"),
        transport=httpx.MockTransport(offline),
    )

    with pytest.raises(AppError) as caught:
        await client.resolve("itunes", "1717140552", user_id="student-123")

    assert caught.value.status == 503
    assert caught.value.code == "music_engine_unavailable"


async def test_engine_failure_is_a_clear_503() -> None:
    client = MusicEngineClient(
        make_settings(music_engine_url="http://music-engine.test"),
        transport=httpx.MockTransport(lambda _request: httpx.Response(502)),
    )
    with pytest.raises(AppError) as caught:
        await client.search("quiet", user_id="student-123")
    assert caught.value.status == 503
    assert caught.value.code == "music_engine_unavailable"


async def test_unset_engine_url_uses_only_the_test_catalogue() -> None:
    client = MusicEngineClient(make_settings(music_engine_url=None))
    songs = await client.search("Window", user_id="student-123")
    assert [(song.id, song.title) for song in songs] == [("1789012345", "Window Seat")]
