"""Server-only Epidemic Sound Developer API client.

Requests send the backend API key and ``x-partner-user-id`` header without ever
exposing secrets to browser clients or logs. Enforces Epidemic Sound's licensing
and caching boundaries:
- Permitted in local/development/test prototyping only; refused when deployed
  unless a commercial agreement is in place.
- Caches search metadata for <= 15 minutes (below the 60-minute limit) and stream
  preview manifests per track so multiple listeners share one /stream call.
"""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings
from app.core.errors import (
    forbidden,
    not_found,
    service_unavailable,
    too_many_requests,
)
from app.core.logging import get_logger
from app.modules.listen.schemas import ListenTrackOut, TrackStreamOut

log = get_logger(__name__)

BASE_URL = "https://api.epidemicsound.com"
# A track id as Epidemic Sound issues them. Checked before an id goes into an upstream
# path, so a crafted one ("../x", "a?b") can never reach another endpoint.
TRACK_ID_PATTERN = r"^[A-Za-z0-9_-]{1,64}$"
DEFAULT_TRANSPORT: httpx.AsyncBaseTransport | None = None
SEARCH_CACHE_TTL_SECONDS = 900  # 15 minutes (below Epidemic Sound 60-min metadata cap)
TRACK_CACHE_TTL_SECONDS = 3300  # 55 minutes
STREAM_CACHE_TTL_SECONDS = 3300  # 55 minutes

LOCAL_PROTOTYPE_NOTE = (
    "Local prototype powered by Epidemic Sound Developer previews (isPreviewOnly). "
    "Public distribution and commercial Listen Together streaming require a paid Partner / "
    "Enterprise license."
)


def valid_track_id(track_id: str) -> bool:
    return re.fullmatch(TRACK_ID_PATTERN, track_id) is not None


def ensure_music_allowed(settings: Settings) -> str:
    """Checks deployment licensing boundary and returns the server-only API key."""
    if settings.app_env.is_deployed:
        raise forbidden(
            "music_license_required",
            "Epidemic Sound streaming requires a commercial partner agreement before deployment.",
        )
    if settings.epidemic_sound_api_key is None:
        raise service_unavailable(
            "music_not_configured",
            "Epidemic Sound API key is not configured on the backend.",
        )
    key = settings.epidemic_sound_api_key.get_secret_value().strip()
    if not key:
        raise service_unavailable(
            "music_not_configured",
            "Epidemic Sound API key is not configured on the backend.",
        )
    return key


def _parse_track(raw: dict[str, Any]) -> ListenTrackOut:
    artists: list[str] = []
    for key in ("mainArtists", "featuredArtists"):
        items = raw.get(key) or []
        if isinstance(items, list):
            for entry in items:
                if isinstance(entry, str) and entry.strip():
                    artists.append(entry.strip())
                elif isinstance(entry, dict) and isinstance(entry.get("name"), str):
                    artists.append(entry["name"].strip())

    images = raw.get("images")
    artwork_url: str | None = None
    if isinstance(images, dict):
        for size in ("M", "S", "default", "L", "XS"):
            candidate = images.get(size)
            if isinstance(candidate, str) and candidate.startswith("https://"):
                artwork_url = candidate
                break

    length_seconds = raw.get("length")
    duration_ms = (
        max(0, int(float(length_seconds) * 1000)) if isinstance(length_seconds, (int, float)) else 0
    )

    genres: list[str] = []
    for entry in raw.get("genres") or []:
        if isinstance(entry, dict) and isinstance(entry.get("name"), str):
            genres.append(entry["name"].strip())

    bpm = raw.get("bpm")
    return ListenTrackOut(
        id=str(raw["id"]),
        title=str(raw.get("title") or "Untitled track"),
        artist=", ".join(artists) if artists else "Unknown artist",
        artwork_url=artwork_url,
        duration_ms=duration_ms,
        bpm=int(bpm) if isinstance(bpm, (int, float)) else None,
        is_preview_only=bool(raw.get("isPreviewOnly", True)),
        genres=genres[:4],
    )


def _search_cache_key(query: str, limit: int) -> str:
    digest = hashlib.sha256(f"{query.strip().lower()}:{limit}".encode()).hexdigest()[:24]
    return f"cc:listen:search:{digest}"


def _track_cache_key(track_id: str) -> str:
    return f"cc:listen:track:{track_id}"


def _stream_cache_key(track_id: str) -> str:
    return f"cc:listen:stream:{track_id}"


def _map_upstream_error(response: httpx.Response) -> Exception:
    status_code = response.status_code
    if status_code == 429:
        return too_many_requests(
            30,
            "music_quota_exceeded",
            "Epidemic Sound rate or evaluation stream quota has been reached.",
        )
    if status_code in (401, 403):
        return forbidden(
            "music_provider_refused",
            "Epidemic Sound API access was refused for this local key or quota.",
        )
    if status_code == 404:
        return not_found("music_track_not_found", "Track not found on Epidemic Sound.")
    return service_unavailable(
        "music_provider_unavailable",
        "Epidemic Sound could not be reached right now.",
    )


async def _cache_tracks(redis: Redis, tracks: list[ListenTrackOut]) -> None:
    if not tracks:
        return
    try:
        pipe = redis.pipeline(transaction=False)
        for track in tracks:
            pipe.set(
                _track_cache_key(track.id),
                track.model_dump_json(),
                ex=TRACK_CACHE_TTL_SECONDS,
            )
        await pipe.execute()
    except RedisError:
        log.warning("listen_track_cache_write_failed")


async def cached_track(redis: Redis, track_id: str) -> ListenTrackOut | None:
    try:
        raw = await redis.get(_track_cache_key(track_id))
    except RedisError:
        return None
    if not raw:
        return None
    try:
        return ListenTrackOut.model_validate_json(raw)
    except ValueError:
        return None


async def search_tracks(
    redis: Redis,
    settings: Settings,
    *,
    query: str,
    partner_user_id: uuid.UUID,
    limit: int = 12,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[ListenTrackOut]:
    api_key = ensure_music_allowed(settings)
    normalized = query.strip()
    cache_key = _search_cache_key(normalized, limit)
    try:
        cached = await redis.get(cache_key)
    except RedisError:
        cached = None
    if cached:
        try:
            tracks = [ListenTrackOut.model_validate(item) for item in json.loads(cached)]
            await _cache_tracks(redis, tracks)
            return tracks
        except (ValueError, TypeError):
            pass

    headers = {
        "Authorization": f"Bearer {api_key}",
        "x-partner-user-id": str(partner_user_id),
        "Accept": "application/json",
    }
    try:
        async with httpx.AsyncClient(
            base_url=BASE_URL, timeout=10.0, transport=transport or DEFAULT_TRANSPORT
        ) as client:
            response = await client.get(
                "/v0/tracks/search",
                params={"query": normalized, "limit": limit},
                headers=headers,
            )
    except httpx.HTTPError as exc:
        log.warning("epidemic_search_transport_error", error_type=type(exc).__name__)
        raise service_unavailable(
            "music_provider_unavailable",
            "Couldn't reach Epidemic Sound right now.",
        ) from exc

    if response.status_code != 200:
        log.warning("epidemic_search_http_error", status_code=response.status_code)
        raise _map_upstream_error(response)

    payload = response.json()
    raw_tracks = payload.get("tracks") or []
    tracks = [
        _parse_track(item) for item in raw_tracks if isinstance(item, dict) and item.get("id")
    ]

    await _cache_tracks(redis, tracks)
    try:
        await redis.set(
            cache_key,
            json.dumps([t.model_dump(mode="json") for t in tracks]),
            ex=SEARCH_CACHE_TTL_SECONDS,
        )
    except RedisError:
        log.warning("listen_search_cache_write_failed")

    return tracks


async def get_stream_url(
    redis: Redis,
    settings: Settings,
    *,
    track_id: str,
    partner_user_id: uuid.UUID,
    transport: httpx.AsyncBaseTransport | None = None,
) -> TrackStreamOut:
    api_key = ensure_music_allowed(settings)
    if not valid_track_id(track_id):
        raise not_found("music_track_not_found", "Track not found on Epidemic Sound.")
    cache_key = _stream_cache_key(track_id)
    now = datetime.now(UTC)

    try:
        cached = await redis.get(cache_key)
    except RedisError:
        cached = None
    if cached:
        try:
            stream = TrackStreamOut.model_validate_json(cached)
            if stream.expires_at is None or stream.expires_at > now:
                return stream
        except ValueError:
            pass

    track_meta = await cached_track(redis, track_id)
    headers = {
        "Authorization": f"Bearer {api_key}",
        "x-partner-user-id": str(partner_user_id),
        "Accept": "application/json",
    }
    try:
        async with httpx.AsyncClient(
            base_url=BASE_URL, timeout=10.0, transport=transport or DEFAULT_TRANSPORT
        ) as client:
            response = await client.get(f"/v0/tracks/{track_id}/stream", headers=headers)
    except httpx.HTTPError as exc:
        log.warning("epidemic_stream_transport_error", error_type=type(exc).__name__)
        raise service_unavailable(
            "music_provider_unavailable",
            "Couldn't reach Epidemic Sound right now.",
        ) from exc

    if response.status_code != 200:
        log.warning("epidemic_stream_http_error", status_code=response.status_code)
        raise _map_upstream_error(response)

    body = response.json()
    stream_url = str(body.get("url") or "").strip()
    if not stream_url.startswith("https://"):
        raise service_unavailable(
            "music_provider_unavailable",
            "Epidemic Sound returned an unusable stream response.",
        )

    expires_at: datetime | None = None
    raw_expires = body.get("expires")
    if isinstance(raw_expires, str) and raw_expires:
        try:
            expires_at = datetime.fromisoformat(raw_expires.replace("Z", "+00:00"))
        except ValueError:
            expires_at = None

    fmt: str = "hls" if ".m3u8" in stream_url else "mp3"
    result = TrackStreamOut(
        track_id=track_id,
        url=stream_url,
        format="hls" if fmt == "hls" else "mp3",
        expires_at=expires_at,
        is_preview_only=track_meta.is_preview_only if track_meta else True,
    )

    ttl = STREAM_CACHE_TTL_SECONDS
    if expires_at is not None:
        until_expiry = int((expires_at - now).total_seconds()) - 60
        ttl = max(30, min(STREAM_CACHE_TTL_SECONDS, until_expiry))
    try:
        await redis.set(cache_key, result.model_dump_json(), ex=ttl)
    except RedisError:
        log.warning("listen_stream_cache_write_failed")

    return result
