"""Server-only client for the standalone Campus Crush Music Engine."""

from __future__ import annotations

import re
from typing import Any, Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.core.config import Settings
from app.core.errors import service_unavailable, unprocessable
from app.modules.campus import song_catalog
from app.modules.campus.schemas import CampusSongMetadata

YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
ITUNES_ID = re.compile(r"^[0-9]{1,20}$")
ALLOWED_YOUTUBE_HOSTS = {
    "music.youtube.com",
    "m.youtube.com",
    "www.youtube.com",
    "youtube.com",
    "youtu.be",
    "www.youtu.be",
}


class EngineTrack(BaseModel):
    model_config = ConfigDict(extra="ignore")

    source: Literal["itunes", "youtube"]
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=160)
    artist: str = Field(min_length=1, max_length=160)
    artwork_url: HttpUrl | None = None
    preview_url: HttpUrl | None = None
    link: HttpUrl
    duration_sec: int | None = None

    def campus(self) -> CampusSongMetadata:
        return CampusSongMetadata(
            source=self.source,
            id=self.id,
            title=self.title,
            artist=self.artist,
            artwork_url=str(self.artwork_url) if self.artwork_url else None,
            preview_url=str(self.preview_url) if self.preview_url else None,
            link=str(self.link),
            duration_sec=self.duration_sec,
        )


def youtube_id(value: str) -> str:
    candidate = value.strip()
    if YOUTUBE_ID.fullmatch(candidate):
        return candidate
    try:
        parsed = urlsplit(candidate)
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme != "https"
            or host not in ALLOWED_YOUTUBE_HOSTS
            or parsed.username is not None
            or parsed.password is not None
            or parsed.port not in (None, 443)
        ):
            raise ValueError
        if host in {"youtu.be", "www.youtu.be"}:
            video_id = parsed.path.strip("/").split("/", maxsplit=1)[0]
        elif parsed.path == "/watch":
            video_id = next(
                (part[2:] for part in parsed.query.split("&") if part.startswith("v=")),
                "",
            )
        else:
            parts = parsed.path.strip("/").split("/")
            video_id = (
                parts[1] if len(parts) == 2 and parts[0] in {"embed", "shorts", "live"} else ""
            )
        if not YOUTUBE_ID.fullmatch(video_id):
            raise ValueError
        return video_id
    except (ValueError, UnicodeError):
        raise unprocessable(
            "invalid_youtube_url", "Provide a valid HTTPS YouTube video link."
        ) from None


class MusicEngineClient:
    """Small async client; engine credentials never leave this API process."""

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self.transport = transport

    @property
    def enabled(self) -> bool:
        return self.settings.music_engine_url is not None

    def _headers(self, user_id: str) -> dict[str, str]:
        headers = {"Accept": "application/json", "X-User": user_id}
        key = self.settings.music_engine_key
        if key is not None:
            headers["Authorization"] = f"Bearer {key.get_secret_value()}"
        return headers

    async def _get_json(
        self,
        path: str,
        *,
        params: dict[str, str],
        user_id: str,
    ) -> Any:
        base_url = self.settings.music_engine_url
        if base_url is None:
            raise RuntimeError("Music Engine HTTP requested while disabled")
        try:
            async with httpx.AsyncClient(
                base_url=base_url,
                timeout=5.0,
                transport=self.transport,
            ) as client:
                response = await client.get(path, params=params, headers=self._headers(user_id))
                response.raise_for_status()
                return response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise service_unavailable(
                "music_engine_unavailable",
                "Music search and playback are temporarily unavailable. Try again shortly.",
            ) from exc

    async def search(self, query: str, *, user_id: str) -> list[CampusSongMetadata]:
        normalized = query.strip()
        if not normalized:
            return []
        if not self.enabled:
            return song_catalog.search_songs(normalized)
        payload = await self._get_json("/music/search", params={"q": normalized}, user_id=user_id)
        raw_results = payload.get("results") if isinstance(payload, dict) else None
        if not isinstance(raw_results, list):
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned an invalid search response."
            )
        return [self._parse_track(item).campus() for item in raw_results if isinstance(item, dict)]

    async def resolve(
        self,
        source: Literal["itunes", "youtube"],
        song_id: str,
        *,
        user_id: str,
    ) -> CampusSongMetadata:
        if source == "itunes" and not ITUNES_ID.fullmatch(song_id):
            raise unprocessable("invalid_music_id", "The Apple Music ID must contain digits only.")
        video_id = youtube_id(song_id) if source == "youtube" else None
        if not self.enabled:
            song = song_catalog.resolve_song(source, video_id or song_id)
            if song is None:
                raise unprocessable("music_track_not_found", "That song is no longer available.")
            return song

        if source == "youtube":
            assert video_id is not None
            payload = await self._get_json(
                "/music/youtube",
                params={"url": f"https://www.youtube.com/watch?v={video_id}"},
                user_id=user_id,
            )
            if not isinstance(payload, dict):
                raise service_unavailable(
                    "music_engine_unavailable", "The Music Engine returned invalid song details."
                )
            track = self._parse_track(payload)
            if track.source != "youtube" or track.id != video_id:
                raise unprocessable(
                    "music_track_not_found", "That YouTube video could not be found."
                )
            return track.campus()

        found = await self.search(song_id, user_id=user_id)
        track = next(
            (item for item in found if item.source == "itunes" and item.id == song_id), None
        )
        if track is None:
            raise unprocessable(
                "music_track_not_found", "That Apple Music song could not be found."
            )
        return track

    @staticmethod
    def _parse_track(payload: dict[str, Any]) -> EngineTrack:
        try:
            return EngineTrack.model_validate(payload)
        except (ValueError, TypeError):
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned invalid song details."
            ) from None
