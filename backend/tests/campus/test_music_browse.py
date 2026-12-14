"""Curated Campus music browse sections are fetched, cached, and rate limited."""

from __future__ import annotations

import httpx
import pytest

from app.core.rate_limit import Limit
from app.modules.campus import router as campus_router
from app.modules.campus.music_client import MusicEngineClient
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import make_student


def reset_browse_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(campus_router, "_music_browse_cache", None)
    monkeypatch.setattr(campus_router, "_music_browse_cache_expires_at", 0.0)
    monkeypatch.setattr(campus_router, "MUSIC_BROWSE_SECTION_DELAY_SECONDS", 0)


def music_engine_track(index: int) -> dict[str, object]:
    return {
        "source": "itunes",
        "id": str(1000000000 + index),
        "title": f"Song {index}",
        "artist": "Campus Artist",
        "artwork_url": "https://images.example.test/cover.jpg",
        "preview_url": "https://audio-ssl.itunes.apple.com/preview.m4a",
        "link": f"https://music.apple.com/song/{1000000000 + index}",
        "duration_sec": 30,
    }


def install_engine(auth: AuthHarness, transport: httpx.AsyncBaseTransport) -> None:
    auth.app.dependency_overrides[campus_router.get_music_engine_client] = lambda: (
        MusicEngineClient(
            auth.app.state.settings.model_copy(
                update={"music_engine_url": "http://music-engine.test"}
            ),
            transport=transport,
        )
    )


async def test_browse_returns_curated_sections_and_limits_tracks(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_browse_cache(monkeypatch)
    await make_student(auth)
    calls: list[str] = []

    def respond(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.params["q"])
        return httpx.Response(
            200,
            json={"results": [music_engine_track(index) for index in range(16)]},
        )

    install_engine(auth, httpx.MockTransport(respond))
    response = await auth.client.get("/v1/campus/music/browse")

    assert response.status_code == 200, response.text
    sections = response.json()["sections"]
    assert [section["title"] for section in sections] == [
        "Trending in India",
        "Bollywood",
        "Chill",
        "Punjabi",
    ]
    assert [len(section["tracks"]) for section in sections] == [15, 15, 15, 15]
    assert all(
        track["previewUrl"] == "https://audio-ssl.itunes.apple.com/preview.m4a"
        for section in sections
        for track in section["tracks"]
    )
    assert len(calls) == 4


async def test_browse_cache_hit_skips_engine_calls(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_browse_cache(monkeypatch)
    await make_student(auth)
    calls: list[str] = []

    def respond(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.params["q"])
        return httpx.Response(200, json={"results": [music_engine_track(0)]})

    install_engine(auth, httpx.MockTransport(respond))
    first = await auth.client.get("/v1/campus/music/browse")
    second = await auth.client.get("/v1/campus/music/browse")

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert len(calls) == 4


async def test_browse_returns_other_sections_when_one_search_fails(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_browse_cache(monkeypatch)
    await make_student(auth)

    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.params["q"] == "Bollywood hits":
            return httpx.Response(503)
        return httpx.Response(200, json={"results": [music_engine_track(1)]})

    install_engine(auth, httpx.MockTransport(respond))
    response = await auth.client.get("/v1/campus/music/browse")

    assert response.status_code == 200, response.text
    assert [section["id"] for section in response.json()["sections"]] == [
        "trending-india",
        "chill",
        "punjabi",
    ]


async def test_browse_has_a_per_user_rate_limit(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_browse_cache(monkeypatch)
    await make_student(auth)
    monkeypatch.setattr(campus_router, "MUSIC_BROWSE_LIMIT", Limit("browse_test", 0, 60))

    response = await auth.client.get("/v1/campus/music/browse")

    assert response.status_code == 429
    assert response.json()["code"] == "rate_limited"
