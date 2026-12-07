"""Listen Together: Redis-backed server-authoritative shared playback rooms.

All membership, controller permissions, room codes, clock timestamps, and
disconnect/reconnect presence updates are validated server-side and broadcast
over ``/v1/realtime`` to real joined participants only.
"""

from __future__ import annotations

import json
import secrets
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, cast

from redis.asyncio import Redis
from redis.exceptions import WatchError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import conflict, forbidden, not_found, unprocessable
from app.core.logging import get_logger
from app.db.models import Profile, User
from app.modules.campus.service import main_photo_urls
from app.modules.listen import provider
from app.modules.listen.schemas import (
    CreateListenRoomIn,
    ListenCommandIn,
    ListenParticipantOut,
    ListenPlaybackOut,
    ListenRoomOut,
    ListenTrackOut,
)
from app.modules.media.service import MediaUrls
from app.modules.realtime.hub import RealtimeHub, to_users
from app.modules.realtime.protocol import event

log = get_logger(__name__)

ROOM_TTL_SECONDS = 4 * 3600
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
MAX_PARTICIPANTS = 12


def _room_key(room_id: uuid.UUID | str) -> str:
    return f"cc:listen:room:{room_id}"


def _code_key(code: str) -> str:
    return f"cc:listen:code:{code.strip().upper()}"


def _new_room_code() -> str:
    return "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(6))


def _clamp_position_ms(state: dict[str, Any], now: datetime) -> int:
    pos = int(state.get("positionMs", 0))
    playing = bool(state.get("playing", False))
    track = state.get("track")
    duration_ms = int(track.get("durationMs", 0)) if isinstance(track, dict) else 0
    if playing:
        eff_raw = state.get("effectiveAt")
        if isinstance(eff_raw, str):
            eff = datetime.fromisoformat(eff_raw)
            pos += max(0, int((now - eff).total_seconds() * 1000))
    pos = max(0, pos)
    if duration_ms > 0:
        pos = min(pos, duration_ms)
    return pos


def _participant_map(raw: dict[str, Any]) -> dict[str, dict[str, Any]]:
    participants = raw.get("participants")
    return participants if isinstance(participants, dict) else {}


def _to_room_out(raw: dict[str, Any], now: datetime) -> ListenRoomOut:
    track_raw = raw.get("track")
    track = ListenTrackOut.model_validate(track_raw) if isinstance(track_raw, dict) else None
    host_id = str(raw["hostUserId"])
    controller_id = str(raw["controllerUserId"])
    participants = sorted(
        (
            ListenParticipantOut(
                user_id=uuid.UUID(uid),
                display_name=str(entry.get("displayName") or "Student"),
                avatar_url=entry.get("avatarUrl"),
                role="host" if uid == host_id else "listener",
                is_controller=(uid == controller_id),
                connected=bool(entry.get("connected", False)),
                joined_at=datetime.fromisoformat(str(entry["joinedAt"])),
            )
            for uid, entry in _participant_map(raw).items()
        ),
        key=lambda p: (0 if p.role == "host" else 1, p.joined_at),
    )
    return ListenRoomOut(
        room_id=uuid.UUID(str(raw["roomId"])),
        room_code=str(raw["roomCode"]),
        host_user_id=uuid.UUID(host_id),
        controller_user_id=uuid.UUID(controller_id),
        track=track,
        playback=ListenPlaybackOut(
            playing=bool(raw.get("playing", False)),
            position_ms=int(raw.get("positionMs", 0)),
            effective_at=datetime.fromisoformat(str(raw["effectiveAt"])),
            server_time=now,
            version=int(raw.get("version", 1)),
            updated_by_user_id=(
                uuid.UUID(str(raw["updatedByUserId"])) if raw.get("updatedByUserId") else None
            ),
        ),
        participants=participants,
        local_prototype_only=True,
        licensing_note=provider.LOCAL_PROTOTYPE_NOTE,
        updated_at=datetime.fromisoformat(str(raw["updatedAt"])),
    )


async def _student_identity(
    db: AsyncSession, urls: MediaUrls, user_id: uuid.UUID
) -> tuple[str, str | None]:
    user = await db.get(User, user_id)
    profile = await db.get(Profile, user_id)
    display_name = profile.name.strip() if profile and profile.name.strip() else None
    if not display_name and user is not None:
        local = user.email.split("@", 1)[0]
        display_name = f"Student · {local}" if local else "Student"
    display_name = display_name or "Student"
    photos = await main_photo_urls(db, urls, [user_id])
    return display_name, photos.get(user_id)


async def _broadcast_room(redis: Redis, raw: dict[str, Any], now: datetime) -> ListenRoomOut:
    out = _to_room_out(raw, now)
    member_ids = [p.user_id for p in out.participants]
    if member_ids:
        payload = event(
            "listen:room:updated",
            at=now,
            roomId=str(out.room_id),
            version=out.playback.version,
            room=out.model_dump(mode="json", by_alias=True),
        )
        try:
            await to_users(redis, member_ids, payload)
        except Exception:
            log.warning("listen_room_broadcast_failed", room_id=str(out.room_id))
    return out


async def _load_room(redis: Redis, room_id: uuid.UUID) -> dict[str, Any]:
    blob = await redis.get(_room_key(room_id))
    if not blob:
        raise not_found("listen_room_not_found", "That listening room has ended or wasn't found.")
    return dict(json.loads(blob))


def _ensure_member(raw: dict[str, Any], user_id: uuid.UUID) -> None:
    if str(user_id) not in _participant_map(raw):
        raise forbidden("not_room_member", "Join this listening room first.")


async def create_room(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    settings: Settings,
    user_id: uuid.UUID,
    body: CreateListenRoomIn,
) -> ListenRoomOut:
    provider.ensure_music_allowed(settings)
    track: ListenTrackOut | None = None
    if body.track_id:
        track = await provider.cached_track(redis, body.track_id)
        if track is None:
            raise unprocessable(
                "music_track_not_found",
                "Search and select a track first before creating a room with it.",
            )

    display_name, avatar_url = await _student_identity(db, urls, user_id)
    now = datetime.now(UTC)
    now_iso = now.isoformat()
    room_id = uuid.uuid4()

    room_code = ""
    for _ in range(10):
        candidate = _new_room_code()
        reserved = await redis.set(_code_key(candidate), str(room_id), ex=ROOM_TTL_SECONDS, nx=True)
        if reserved:
            room_code = candidate
            break
    if not room_code:
        raise conflict("room_code_unavailable", "Couldn't allocate a room code. Try again.")

    uid_str = str(user_id)
    raw: dict[str, Any] = {
        "roomId": str(room_id),
        "roomCode": room_code,
        "hostUserId": uid_str,
        "controllerUserId": uid_str,
        "track": track.model_dump(mode="json") if track else None,
        "playing": False,
        "positionMs": 0,
        "effectiveAt": now_iso,
        "version": 1,
        "updatedByUserId": None,
        "updatedAt": now_iso,
        "participants": {
            uid_str: {
                "displayName": display_name,
                "avatarUrl": avatar_url,
                "connected": True,
                "joinedAt": now_iso,
            }
        },
    }
    await redis.set(_room_key(room_id), json.dumps(raw, separators=(",", ":")), ex=ROOM_TTL_SECONDS)
    return _to_room_out(raw, now)


async def _mutate_room(
    redis: Redis,
    room_id: uuid.UUID,
    mutator: Callable[[dict[str, Any], datetime], bool | None],
) -> tuple[dict[str, Any] | None, datetime]:
    """Atomically reads, mutates, and persists a room snapshot under Redis WATCH."""
    key = _room_key(room_id)
    for _ in range(6):
        async with redis.pipeline(transaction=True) as pipe:
            try:
                await pipe.watch(key)
                blob = await pipe.get(key)
                if not blob:
                    raise not_found(
                        "listen_room_not_found",
                        "That listening room has ended or wasn't found.",
                    )
                raw = dict(json.loads(blob))
                now = datetime.now(UTC)
                delete_room = mutator(raw, now)
                cast(Any, pipe).multi()
                if delete_room is True:
                    pipe.delete(key)
                    pipe.delete(_code_key(str(raw["roomCode"])))
                    await pipe.execute()
                    return None, now
                pipe.set(key, json.dumps(raw, separators=(",", ":")), ex=ROOM_TTL_SECONDS)
                pipe.expire(_code_key(str(raw["roomCode"])), ROOM_TTL_SECONDS)
                await pipe.execute()
                return raw, now
            except WatchError:
                continue
    raise conflict("version_conflict", "Concurrent room update; try again.")


async def join_room_by_code(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    settings: Settings,
    user_id: uuid.UUID,
    room_code: str,
) -> ListenRoomOut:
    provider.ensure_music_allowed(settings)
    raw_room_id = await redis.get(_code_key(room_code))
    if not raw_room_id:
        raise not_found("listen_room_not_found", "No open listening room matches that code.")
    room_id_text = raw_room_id.decode() if isinstance(raw_room_id, bytes) else str(raw_room_id)
    room_id = uuid.UUID(room_id_text)

    display_name, avatar_url = await _student_identity(db, urls, user_id)
    uid_str = str(user_id)

    def mutate(raw: dict[str, Any], now: datetime) -> None:
        participants = _participant_map(raw)
        if uid_str not in participants and len(participants) >= MAX_PARTICIPANTS:
            raise conflict("listen_room_full", "This listening room is full right now.")
        now_iso = now.isoformat()
        existing = participants.get(uid_str)
        participants[uid_str] = {
            "displayName": display_name,
            "avatarUrl": avatar_url,
            "connected": True,
            "joinedAt": existing["joinedAt"] if existing else now_iso,
        }
        raw["participants"] = participants
        raw["updatedAt"] = now_iso

    updated, now = await _mutate_room(redis, room_id, mutate)
    assert updated is not None
    return await _broadcast_room(redis, updated, now)


async def get_room(
    redis: Redis, settings: Settings, user_id: uuid.UUID, room_id: uuid.UUID
) -> ListenRoomOut:
    provider.ensure_music_allowed(settings)
    raw = await _load_room(redis, room_id)
    _ensure_member(raw, user_id)
    return _to_room_out(raw, datetime.now(UTC))


async def command_playback(
    redis: Redis,
    settings: Settings,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
    body: ListenCommandIn,
) -> ListenRoomOut:
    provider.ensure_music_allowed(settings)
    new_track: ListenTrackOut | None = None
    if body.action == "set_track":
        if not body.track_id:
            raise unprocessable("music_track_required", "Pick a track first.")
        new_track = await provider.cached_track(redis, body.track_id)
        if new_track is None:
            raise unprocessable(
                "music_track_not_found",
                "Search and select a track before cueing it in the room.",
            )

    uid_str = str(user_id)

    def mutate(raw: dict[str, Any], now: datetime) -> None:
        _ensure_member(raw, user_id)
        if str(raw["controllerUserId"]) != uid_str:
            raise forbidden(
                "not_playback_controller",
                "Only the playback controller can change playback.",
            )
        version = int(raw.get("version", 1))
        if body.expected_version is not None and body.expected_version != version:
            raise conflict("version_conflict", "Playback changed; state refreshed.")

        now_iso = now.isoformat()
        current_track = raw.get("track")
        duration_ms = (
            int(current_track.get("durationMs", 0)) if isinstance(current_track, dict) else 0
        )

        if body.action == "set_track":
            assert new_track is not None
            raw["track"] = new_track.model_dump(mode="json")
            raw["positionMs"] = 0
            raw["playing"] = True
        elif body.action == "play":
            if current_track is None:
                raise unprocessable("music_track_required", "Pick a track first.")
            pos = (
                min(body.position_ms, duration_ms)
                if body.position_ms is not None and duration_ms > 0
                else (
                    body.position_ms
                    if body.position_ms is not None
                    else _clamp_position_ms(raw, now)
                )
            )
            if duration_ms > 0 and pos >= duration_ms:
                pos = 0
            raw["positionMs"] = pos
            raw["playing"] = True
        elif body.action == "pause":
            pos = (
                min(body.position_ms, duration_ms)
                if body.position_ms is not None and duration_ms > 0
                else (
                    body.position_ms
                    if body.position_ms is not None
                    else _clamp_position_ms(raw, now)
                )
            )
            raw["positionMs"] = pos
            raw["playing"] = False
        elif body.action == "seek":
            if current_track is None or body.position_ms is None:
                raise unprocessable("seek_invalid", "Choose a track and position to seek.")
            pos = min(body.position_ms, duration_ms) if duration_ms > 0 else body.position_ms
            raw["positionMs"] = max(0, pos)

        raw["effectiveAt"] = now_iso
        raw["version"] = version + 1
        raw["updatedByUserId"] = uid_str
        raw["updatedAt"] = now_iso

    updated, now = await _mutate_room(redis, room_id, mutate)
    assert updated is not None
    return await _broadcast_room(redis, updated, now)


async def transfer_controller(
    redis: Redis,
    settings: Settings,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
    target_user_id: uuid.UUID,
) -> ListenRoomOut:
    provider.ensure_music_allowed(settings)
    uid_str = str(user_id)
    target_str = str(target_user_id)

    def mutate(raw: dict[str, Any], now: datetime) -> None:
        _ensure_member(raw, user_id)
        if str(raw["hostUserId"]) != uid_str:
            raise forbidden("not_room_host", "Only the room host can assign playback control.")
        participants = _participant_map(raw)
        if target_str not in participants:
            raise unprocessable("participant_not_found", "That listener isn't in the room.")
        raw["controllerUserId"] = target_str
        raw["version"] = int(raw.get("version", 1)) + 1
        raw["updatedByUserId"] = uid_str
        raw["updatedAt"] = now.isoformat()

    updated, now = await _mutate_room(redis, room_id, mutate)
    assert updated is not None
    return await _broadcast_room(redis, updated, now)


async def leave_room(
    redis: Redis, settings: Settings, user_id: uuid.UUID, room_id: uuid.UUID
) -> None:
    provider.ensure_music_allowed(settings)
    uid_str = str(user_id)
    changed = True

    def mutate(raw: dict[str, Any], now: datetime) -> bool | None:
        nonlocal changed
        participants = _participant_map(raw)
        if uid_str not in participants:
            changed = False
            return None
        participants.pop(uid_str, None)
        if not participants:
            return True
        if str(raw["hostUserId"]) == uid_str:
            remaining = sorted(
                participants.items(),
                key=lambda kv: (0 if kv[1].get("connected") else 1, kv[1]["joinedAt"]),
            )
            next_host = remaining[0][0]
            raw["hostUserId"] = next_host
            if str(raw["controllerUserId"]) == uid_str:
                raw["controllerUserId"] = next_host
        elif str(raw["controllerUserId"]) == uid_str:
            raw["controllerUserId"] = raw["hostUserId"]
        raw["participants"] = participants
        raw["version"] = int(raw.get("version", 1)) + 1
        raw["updatedAt"] = now.isoformat()
        return None

    try:
        updated, now = await _mutate_room(redis, room_id, mutate)
    except Exception:
        return
    if updated is not None and changed:
        await _broadcast_room(redis, updated, now)


async def set_participant_connected(
    redis: Redis,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
    *,
    connected: bool,
) -> ListenRoomOut | None:
    uid_str = str(user_id)
    changed = False

    def mutate(raw: dict[str, Any], now: datetime) -> None:
        nonlocal changed
        participants = _participant_map(raw)
        entry = participants.get(uid_str)
        if entry is None or bool(entry.get("connected")) == connected:
            return
        entry["connected"] = connected
        raw["updatedAt"] = now.isoformat()
        changed = True

    try:
        updated, now = await _mutate_room(redis, room_id, mutate)
    except Exception:
        return None
    if updated is None:
        return None
    if not changed:
        return _to_room_out(updated, now)
    return await _broadcast_room(redis, updated, now)


async def on_ws_leave_cleanup(
    redis: Redis,
    hub: RealtimeHub,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
) -> None:
    """Marks participant disconnected only if they have no other open socket in this room."""
    still_in_room = any(
        getattr(conn, "listen_room_id", None) == room_id for conn in hub._by_user.get(user_id, ())
    )
    if not still_in_room:
        await set_participant_connected(redis, user_id, room_id, connected=False)
