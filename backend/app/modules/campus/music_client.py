"""Server-only client for the standalone Campus Crush Music Engine."""

from __future__ import annotations

import re
from typing import Any, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.core.config import Settings
from app.core.errors import service_unavailable, unprocessable
from app.modules.campus import song_catalog
from app.modules.campus.schemas import CampusSongMetadata

ITUNES_ID = re.compile(r"^[0-9]{1,15}$")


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
        not_found_is_none: bool = False,
    ) -> Any | None:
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
                if not_found_is_none and response.status_code == 404:
                    return None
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
        return [
            self._parse_track(item).campus()
            for item in raw_results
            if isinstance(item, dict) and item.get("source") == "itunes"
        ]

    async def resolve(
        self,
        source: Literal["itunes"],
        song_id: str,
        *,
        user_id: str,
    ) -> CampusSongMetadata:
        if source == "itunes" and not ITUNES_ID.fullmatch(song_id):
            raise unprocessable("invalid_music_id", "The Apple Music ID must contain digits only.")
        if not self.enabled:
            song = song_catalog.resolve_song(source, song_id)
            if song is None:
                raise unprocessable("music_track_not_found", "That song is no longer available.")
            return song

        payload = await self._get_json(
            "/music/track",
            params={"source": "itunes", "id": song_id},
            user_id=user_id,
            not_found_is_none=True,
        )
        if payload is None:
            raise unprocessable(
                "music_track_not_found", "That Apple Music song could not be found."
            )
        if not isinstance(payload, dict):
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned invalid song details."
            )
        track = self._parse_track(payload)
        if track.source != "itunes" or track.id != song_id:
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned invalid song details."
            )
        return track.campus()

    @staticmethod
    def _parse_track(payload: dict[str, Any]) -> EngineTrack:
        try:
            return EngineTrack.model_validate(payload)
        except (ValueError, TypeError):
            raise service_unavailable(
                "music_engine_unavailable", "The Music Engine returned invalid song details."
            ) from None
