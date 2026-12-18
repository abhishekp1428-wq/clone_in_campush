"""Server-side client for the local Music Engine's iTunes catalogue."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import httpx
from pydantic import HttpUrl, TypeAdapter, ValidationError

from app.core.config import Settings
from app.core.errors import service_unavailable, unprocessable

TIMEOUT_SECONDS = 5.0
PREVIEW_CACHE_SECONDS = 180
_HTTPS_URL = TypeAdapter(HttpUrl)
_preview_cache: dict[str, tuple[float, str]] = {}
_preview_lock = asyncio.Lock()


@dataclass(frozen=True, slots=True)
class EngineTrack:
    id: str
    title: str
    artist: str
    artwork_url: str
    preview_url: str | None
    link: str
    duration_ms: int


@dataclass(frozen=True, slots=True)
class EngineSection:
    id: str
    title: str
    tracks: tuple[EngineTrack, ...]


_BROWSE_QUERIES = (
    ("bollywood", "Bollywood favourites"),
    ("indie", "Indie finds"),
    ("study", "Study break"),
    ("love", "Love songs"),
)


def _https_url(value: object, *, required: bool, apple_host: bool = False) -> str | None:
    if value is None and not required:
        return None
    try:
        parsed = _HTTPS_URL.validate_python(value)
        host = (urlsplit(str(parsed)).hostname or "").lower()
        if not apple_host or host.endswith((".mzstatic.com", ".itunes.apple.com")):
            return str(parsed)
    except (ValidationError, TypeError, ValueError):
        pass
    if required:
        raise service_unavailable(
            "music_engine_unavailable", "The Music Engine returned invalid track data."
        )
    return None


def _track(raw: Any, *, expected_id: str | None = None) -> EngineTrack:
    if not isinstance(raw, dict):
        raise service_unavailable(
            "music_engine_unavailable", "The Music Engine returned invalid track data."
        )
    track_id = str(raw.get("id", ""))
    title = raw.get("title")
    artist = raw.get("artist")
    duration_sec = raw.get("duration_sec")
    if (
        raw.get("source") != "itunes"
        or not track_id.isdigit()
        or (expected_id is not None and track_id != expected_id)
        or not isinstance(title, str)
        or not title.strip()
        or not isinstance(artist, str)
        or not artist.strip()
        or not isinstance(duration_sec, int)
        or duration_sec <= 0
    ):
        raise service_unavailable(
            "music_engine_unavailable", "The Music Engine returned invalid track data."
        )
    return EngineTrack(
        id=track_id,
        title=title.strip(),
        artist=artist.strip(),
        artwork_url=_https_url(raw.get("artwork_url"), required=True) or "",
        preview_url=_https_url(raw.get("preview_url"), required=False, apple_host=True),
        link=_https_url(raw.get("link"), required=True) or "",
        duration_ms=min(duration_sec * 1000, 30_000),
    )


class MusicEngineClient:
    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = settings.music_engine_url.rstrip("/")
        self.key = (
            settings.music_engine_key.get_secret_value()
            if settings.music_engine_key is not None
            else None
        )
        self.transport = transport

    async def _get(self, path: str, user_id: str, params: dict[str, str]) -> Any:
        headers = {"X-User": user_id}
        if self.key:
            headers["X-API-Key"] = self.key
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url,
                timeout=TIMEOUT_SECONDS,
                transport=self.transport,
            ) as client:
                response = await client.get(path, params=params, headers=headers)
        except httpx.HTTPError as exc:
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine is unavailable right now."
            ) from exc
        if response.status_code == 404 and path == "/music/track":
            raise unprocessable("track_not_found", "That iTunes song isn't available.")
        if response.status_code != 200:
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine is unavailable right now."
            )
        try:
            return response.json()
        except ValueError as exc:
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned an invalid response."
            ) from exc

    async def search(self, q: str, user_id: str) -> list[EngineTrack]:
        payload = await self._get("/music/search", user_id, {"q": q})
        results = payload.get("results") if isinstance(payload, dict) else None
        if not isinstance(results, list):
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned an invalid response."
            )
        return [
            _track(row)
            for row in results
            if isinstance(row, dict) and row.get("source") == "itunes"
        ]

    async def browse(self, user_id: str) -> list[EngineSection]:
        sections: list[EngineSection] = []
        for query, title in _BROWSE_QUERIES:
            tracks = await self.search(query, user_id)
            sections.append(EngineSection(id=query, title=title, tracks=tuple(tracks[:8])))
        return sections

    async def track(self, source: str, track_id: str, user_id: str) -> EngineTrack:
        if source != "itunes" or not track_id.isdigit() or len(track_id) > 15:
            raise unprocessable("track_not_found", "That iTunes song isn't available.")
        payload = await self._get("/music/track", user_id, {"source": source, "id": track_id})
        return _track(payload, expected_id=track_id)

    async def preview(self, source: str, track_id: str, user_id: str) -> tuple[str, int]:
        key = f"{self.base_url}:{source}:{track_id}"
        async with _preview_lock:
            cached = _preview_cache.get(key)
            now = time.monotonic()
            if cached is not None and cached[0] > now:
                return cached[1], 30_000
            resolved = await self.track(source, track_id, user_id)
            if resolved.preview_url is None:
                raise service_unavailable(
                    "music_engine_unavailable", "The Music Engine returned no safe preview URL."
                )
            _preview_cache[key] = (time.monotonic() + PREVIEW_CACHE_SECONDS, resolved.preview_url)
            return resolved.preview_url, resolved.duration_ms
