"""Campus Games service: authoritative multiplayer state, rooms, invites, and stats."""

from __future__ import annotations

import secrets
import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import desc, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import conflict, forbidden, gone, not_found, unprocessable
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import MatchStatus
from app.db.models import (
    CampusGameInvite,
    CampusGamePlayer,
    CampusGameRoom,
    CampusGameStats,
    Match,
    Profile,
    Report,
    User,
)
from app.modules.campus.schemas import CampusPersonOut
from app.modules.campus.service import main_photo_urls, person_out, require_profile
from app.modules.campus_games.engines import GameRuleError, chess, ludo, quiz, word
from app.modules.campus_games.schemas import (
    AchievementOut,
    ActiveRoomRefOut,
    CampusGameInviteOut,
    CreateRoomIn,
    FriendOnlineOut,
    GamePlayerOut,
    GameRoomOut,
    GamesLobbyOut,
    GameStatsOut,
    GameType,
    LeaderboardEntryOut,
    OpenRoomSummaryOut,
    PlayerGameProfileOut,
    PresenceLabel,
    RecentMatchOut,
)
from app.modules.media.service import MediaUrls
from app.modules.moderation.policy import account_usable, can_interact, not_blocked_between
from app.modules.realtime.hub import to_users
from app.modules.realtime.presence import PresenceStore
from app.modules.realtime.protocol import event

log = get_logger(__name__)

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
INVITE_TTL = timedelta(seconds=120)
STALE_WAITING_TTL = timedelta(minutes=30)
STALE_PLAYING_TTL = timedelta(hours=3)

ROOM_CREATE_LIMIT = Limit("campus_game_create", 20, 3_600)
ACTION_LIMIT = Limit("campus_game_action", 180, 60)
INVITE_LIMIT = Limit("campus_game_invite", 30, 3_600)

ACHIEVEMENT_DEFS: dict[str, tuple[str, str, str]] = {
    "first_match": ("First Match", "Finished your first Campus Game", "gamepad"),
    "first_win": ("First Victory", "Won your first Campus Game", "trophy"),
    "ludo_champ": ("Ludo Legend", "Won a Ludo match", "dice"),
    "chess_master": ("Checkmate", "Won a game of Chess", "crown"),
    "quiz_whiz": ("Quiz Whiz", "Won a Quiz Battle", "zap"),
    "word_smith": ("Wordsmith", "Won a Word Battle", "sparkles"),
    "streak_3": ("On Fire", "Won 3 matches in a row", "flame"),
    "veteran_10": ("Campus Regular", "Played 10 Campus Games", "star"),
}


# --- helpers -----------------------------------------------------------------------------------


def _max_players_for(game_type: GameType, requested: int) -> int:
    if game_type in ("chess", "quiz_battle"):
        return 2
    return max(2, min(4, requested))


async def _generate_room_code(db: AsyncSession) -> str:
    for _ in range(12):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        taken = await db.scalar(select(CampusGameRoom.id).where(CampusGameRoom.room_code == code))
        if taken is None:
            return code
    raise conflict("code_generation_failed", "Could not allocate a room code. Try again.")


async def _profiles_map(
    db: AsyncSession, urls: MediaUrls, user_ids: list[uuid.UUID]
) -> tuple[dict[uuid.UUID, Profile], dict[uuid.UUID, CampusPersonOut]]:
    if not user_ids:
        return {}, {}
    unique_ids = list(dict.fromkeys(user_ids))
    profiles = (await db.scalars(select(Profile).where(Profile.user_id.in_(unique_ids)))).all()
    faces = await main_photo_urls(db, urls, unique_ids)
    p_map = {p.user_id: p for p in profiles}
    c_map = {p.user_id: person_out(p, faces.get(p.user_id)) for p in profiles}
    return p_map, c_map


def _stats_out(row: CampusGameStats | None) -> GameStatsOut:
    if row is None:
        return GameStatsOut(
            games_played=0,
            wins=0,
            losses=0,
            draws=0,
            total_points=0,
            current_streak=0,
            best_streak=0,
            ludo_wins=0,
            chess_wins=0,
            quiz_wins=0,
            word_wins=0,
            achievements=[],
        )
    achievements: list[AchievementOut] = []
    for item in row.achievements_json or []:
        aid = item.get("id", "")
        meta = ACHIEVEMENT_DEFS.get(aid)
        if meta:
            achievements.append(
                AchievementOut(
                    id=aid,
                    title=meta[0],
                    description=meta[1],
                    icon=meta[2],
                    unlocked_at=datetime.fromisoformat(item["unlockedAt"]),
                )
            )
    return GameStatsOut(
        games_played=row.games_played,
        wins=row.wins,
        losses=row.losses,
        draws=row.draws,
        total_points=row.total_points,
        current_streak=row.current_streak,
        best_streak=row.best_streak,
        ludo_wins=row.ludo_wins,
        chess_wins=row.chess_wins,
        quiz_wins=row.quiz_wins,
        word_wins=row.word_wins,
        achievements=achievements,
    )


def _publicize_state(
    room: CampusGameRoom,
    id_to_public: dict[uuid.UUID, uuid.UUID],
    viewer_id: uuid.UUID,
) -> dict[str, Any]:
    raw = room.state_json or {}
    if not raw or room.status == "waiting":
        return {}

    def pub(uid_str: str | None) -> str | None:
        if not uid_str:
            return None
        try:
            uid = uuid.UUID(uid_str)
            return str(id_to_public.get(uid, uid))
        except ValueError:
            return uid_str

    if room.game_type == "ludo":
        players_out = []
        for p in raw.get("players", []):
            cp = dict(p)
            cp["publicId"] = pub(cp.pop("userId", None))
            players_out.append(cp)
        return {
            **raw,
            "players": players_out,
            "winnerPublicId": pub(raw.get("winnerUserId")),
        }

    if room.game_type == "chess":
        players = raw.get("players", {})
        return {
            **{k: v for k, v in raw.items() if k != "positionCounts"},
            "players": {
                "w": pub(players.get("w")),
                "b": pub(players.get("b")),
            },
            "winnerPublicId": pub(raw.get("winnerUserId")),
            "drawOfferedBy": pub(raw.get("drawOfferedBy")),
        }

    if room.game_type == "quiz_battle":
        view = quiz.public_view(raw, str(viewer_id))
        view["players"] = [pub(u) for u in view["players"]]
        view["scores"] = {pub(u) or u: sc for u, sc in view["scores"].items()}
        view["winnerPublicId"] = pub(view.pop("winnerUserId", None))
        for rnd in view["roundHistory"]:
            rnd["playerResults"] = {
                pub(u) or u: res for u, res in rnd.get("playerResults", {}).items()
            }
        return view

    if room.game_type == "word_battle":
        view = word.public_view(raw, str(viewer_id))
        view["players"] = [pub(u) for u in view["players"]]
        view["scores"] = {pub(u) or u: sc for u, sc in view["scores"].items()}
        view["submissionCounts"] = {pub(u) or u: cnt for u, cnt in view["submissionCounts"].items()}
        view["winnerPublicId"] = pub(view.pop("winnerUserId", None))
        for rnd in view["allRounds"]:
            rnd["submissions"] = {
                pub(u) or u: subs for u, subs in rnd.get("submissions", {}).items()
            }
        return view

    return raw


async def _room_out(
    db: AsyncSession,
    urls: MediaUrls,
    room: CampusGameRoom,
    viewer_id: uuid.UUID,
) -> GameRoomOut:
    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    user_ids = [p.user_id for p in players] + [room.host_user_id]
    if room.winner_user_id:
        user_ids.append(room.winner_user_id)
    p_map, c_map = await _profiles_map(db, urls, user_ids)
    id_to_public = {uid: p.public_id for uid, p in p_map.items()}

    players_out: list[GamePlayerOut] = []
    for gp in players:
        person = c_map.get(gp.user_id)
        if person is None:
            continue
        players_out.append(
            GamePlayerOut(
                public_id=person.public_id,
                name=person.name,
                photo_url=person.photo_url,
                seat=gp.seat,
                score=gp.score,
                result=gp.result,  # type: ignore[arg-type]
                connected=gp.connected,
                is_me=gp.user_id == viewer_id,
                is_host=gp.user_id == room.host_user_id,
            )
        )

    host_pub = id_to_public.get(room.host_user_id, room.host_user_id)
    winner_pub = id_to_public.get(room.winner_user_id) if room.winner_user_id else None
    return GameRoomOut(
        id=room.id,
        room_code=room.room_code,
        game_type=room.game_type,  # type: ignore[arg-type]
        visibility=room.visibility,  # type: ignore[arg-type]
        status=room.status,  # type: ignore[arg-type]
        max_players=room.max_players,
        version=room.version,
        host_public_id=host_pub,
        winner_public_id=winner_pub,
        players=players_out,
        state=_publicize_state(room, id_to_public, viewer_id),
        started_at=room.started_at,
        ended_at=room.ended_at,
        created_at=room.created_at,
        updated_at=room.updated_at,
    )


async def _notify_room(
    redis: Redis, room_id: uuid.UUID, user_ids: list[uuid.UUID], version: int
) -> None:
    if not user_ids:
        return
    with suppress(Exception):
        await to_users(
            redis,
            user_ids,
            event("campus_game:state", roomId=str(room_id), version=version),
        )


async def cleanup_stale_rooms(db: AsyncSession) -> None:
    """Cancels abandoned waiting rooms and expires old pending invites."""
    now = datetime.now(UTC)
    waiting_cutoff = now - STALE_WAITING_TTL
    stale_rooms = (
        await db.scalars(
            select(CampusGameRoom).where(
                CampusGameRoom.status == "waiting",
                CampusGameRoom.updated_at < waiting_cutoff,
            )
        )
    ).all()
    for r in stale_rooms:
        r.status = "cancelled"
        r.ended_at = now
        r.version += 1

    expired_invites = (
        await db.scalars(
            select(CampusGameInvite).where(
                CampusGameInvite.status == "pending",
                CampusGameInvite.expires_at < now,
            )
        )
    ).all()
    for inv in expired_invites:
        inv.status = "expired"
    if stale_rooms or expired_invites:
        await db.commit()


# --- finalization & stats ----------------------------------------------------------------------


def _grant_achievement(
    unlocked: list[dict[str, Any]], have: set[str], aid: str, now_iso: str
) -> None:
    if aid not in have and aid in ACHIEVEMENT_DEFS:
        have.add(aid)
        unlocked.append({"id": aid, "unlockedAt": now_iso})


async def _finalize_match(
    db: AsyncSession,
    room: CampusGameRoom,
    players: list[CampusGamePlayer],
    scores: dict[str, int],
    winner_id_str: str | None,
    is_draw: bool,
) -> None:
    now = datetime.now(UTC)
    room.status = "finished"
    room.ended_at = now
    winner_uuid = uuid.UUID(winner_id_str) if winner_id_str else None
    room.winner_user_id = winner_uuid

    for gp in players:
        uid_str = str(gp.user_id)
        gp.score = int(scores.get(uid_str, gp.score))
        if is_draw:
            gp.result = "draw"
        elif winner_uuid is not None:
            gp.result = "win" if gp.user_id == winner_uuid else "loss"
        else:
            gp.result = "draw"

        # Upsert stats row
        await db.execute(
            insert(CampusGameStats)
            .values(user_id=gp.user_id, college_id=room.college_id)
            .on_conflict_do_nothing(index_elements=[CampusGameStats.user_id])
        )
        stats = await db.get(CampusGameStats, gp.user_id, with_for_update=True)
        if stats is None:
            continue

        stats.games_played += 1
        earned_points = max(10, gp.score) if gp.result == "win" else max(5, gp.score // 2)
        if gp.result == "win":
            stats.wins += 1
            stats.current_streak += 1
            stats.best_streak = max(stats.best_streak, stats.current_streak)
            stats.total_points += earned_points + 50
            if room.game_type == "ludo":
                stats.ludo_wins += 1
            elif room.game_type == "chess":
                stats.chess_wins += 1
            elif room.game_type == "quiz_battle":
                stats.quiz_wins += 1
            elif room.game_type == "word_battle":
                stats.word_wins += 1
        elif gp.result == "draw":
            stats.draws += 1
            stats.total_points += earned_points + 20
        else:
            stats.losses += 1
            stats.current_streak = 0
            stats.total_points += earned_points

        # Unlock achievements
        unlocked = list(stats.achievements_json or [])
        have: set[str] = {str(a["id"]) for a in unlocked if isinstance(a, dict) and "id" in a}
        now_iso = now.isoformat()

        if stats.games_played >= 1:
            _grant_achievement(unlocked, have, "first_match", now_iso)
        if stats.wins >= 1:
            _grant_achievement(unlocked, have, "first_win", now_iso)
        if stats.ludo_wins >= 1:
            _grant_achievement(unlocked, have, "ludo_champ", now_iso)
        if stats.chess_wins >= 1:
            _grant_achievement(unlocked, have, "chess_master", now_iso)
        if stats.quiz_wins >= 1:
            _grant_achievement(unlocked, have, "quiz_whiz", now_iso)
        if stats.word_wins >= 1:
            _grant_achievement(unlocked, have, "word_smith", now_iso)
        if stats.current_streak >= 3:
            _grant_achievement(unlocked, have, "streak_3", now_iso)
        if stats.games_played >= 10:
            _grant_achievement(unlocked, have, "veteran_10", now_iso)

        stats.achievements_json = unlocked


def _sync_room_timer(room: CampusGameRoom) -> tuple[bool, dict[str, int], str | None, bool]:
    """Advances timed Quiz Battle or Word Battle rounds if their deadline has elapsed."""
    if room.status != "playing":
        return False, {}, None, False
    now = datetime.now(UTC)
    if room.game_type == "quiz_battle":
        new_state, scores, winner, is_draw, changed = quiz.sync_tick(room.state_json, now=now)
        if changed:
            room.state_json = new_state
            room.version += 1
            return True, scores, winner, is_draw
    elif room.game_type == "word_battle":
        new_state, scores, winner, is_draw, changed = word.sync_tick(room.state_json, now=now)
        if changed:
            room.state_json = new_state
            room.version += 1
            return True, scores, winner, is_draw
    return False, {}, None, False


# --- rooms -------------------------------------------------------------------------------------


async def create_room(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    limiter: RateLimiter,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    body: CreateRoomIn,
) -> GameRoomOut:
    await require_profile(db, user_id)
    await limiter.hit(ROOM_CREATE_LIMIT, str(user_id))
    await cleanup_stale_rooms(db)

    # Check if already in an active room
    existing = await db.scalar(
        select(CampusGameRoom)
        .join(CampusGamePlayer, CampusGamePlayer.room_id == CampusGameRoom.id)
        .where(
            CampusGamePlayer.user_id == user_id,
            CampusGameRoom.status.in_(["waiting", "playing"]),
        )
    )
    if existing is not None:
        if existing.status == "playing":
            raise conflict("already_playing", "Finish or leave your active match first.")
        # Auto-leave previous waiting room if host or player
        if existing.host_user_id == user_id:
            existing.status = "cancelled"
            existing.ended_at = datetime.now(UTC)
            existing.version += 1
        else:
            await db.delete(await db.get(CampusGamePlayer, (existing.id, user_id)))

    max_players = _max_players_for(body.game_type, body.max_players)
    code = await _generate_room_code(db)
    now = datetime.now(UTC)
    room = CampusGameRoom(
        id=uuid7(),
        room_code=code,
        college_id=college_id,
        host_user_id=user_id,
        game_type=body.game_type,
        visibility=body.visibility,
        status="waiting",
        max_players=max_players,
        version=1,
        state_json={},
        settings_json={"maxPlayers": max_players},
        created_at=now,
        updated_at=now,
    )
    db.add(room)
    await db.flush()
    db.add(
        CampusGamePlayer(
            room_id=room.id,
            user_id=user_id,
            seat=0,
            score=0,
            connected=True,
            last_seen_at=now,
            joined_at=now,
        )
    )
    await db.commit()

    if body.invite_public_id is not None:
        await send_invite(db, redis, urls, limiter, user_id, room.id, body.invite_public_id)

    return await _room_out(db, urls, room, user_id)


async def join_room_by_code(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    room_code: str,
) -> GameRoomOut:
    await require_profile(db, user_id)
    clean_code = room_code.strip().upper()
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.room_code == clean_code).with_for_update()
    )
    if room is None or room.college_id != college_id:
        raise not_found("room_not_found", "No room found with that code.")
    return await _join_locked_room(db, redis, urls, user_id, room)


async def join_room_by_id(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    room_id: uuid.UUID,
) -> GameRoomOut:
    await require_profile(db, user_id)
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.id == room_id).with_for_update()
    )
    if room is None or room.college_id != college_id:
        raise not_found("room_not_found", "That game room isn't available.")
    return await _join_locked_room(db, redis, urls, user_id, room)


async def _join_locked_room(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    room: CampusGameRoom,
) -> GameRoomOut:
    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    now = datetime.now(UTC)

    # Reconnection if already seated!
    for gp in players:
        if gp.user_id == user_id:
            gp.connected = True
            gp.last_seen_at = now
            await db.commit()
            return await _room_out(db, urls, room, user_id)

    if room.status != "waiting":
        raise conflict("room_already_started", "That match has already started or ended.")
    if len(players) >= room.max_players:
        raise conflict("room_full", "That room is already full.")

    # Verify interaction policy (not blocked/suspended) with every seated player
    for gp in players:
        if not await can_interact(db, user_id, gp.user_id):
            raise not_found("room_not_found", "That game room isn't available.")

    # Ensure not busy in another active playing room
    other_playing = await db.scalar(
        select(CampusGameRoom.id)
        .join(CampusGamePlayer, CampusGamePlayer.room_id == CampusGameRoom.id)
        .where(
            CampusGamePlayer.user_id == user_id,
            CampusGameRoom.id != room.id,
            CampusGameRoom.status == "playing",
        )
    )
    if other_playing is not None:
        raise conflict("already_playing", "Finish your current match before joining another.")

    used_seats = {gp.seat for gp in players}
    next_seat = next(s for s in range(room.max_players) if s not in used_seats)
    db.add(
        CampusGamePlayer(
            room_id=room.id,
            user_id=user_id,
            seat=next_seat,
            score=0,
            connected=True,
            last_seen_at=now,
            joined_at=now,
        )
    )
    room.version += 1
    room.updated_at = now
    await db.commit()

    notify_ids = [gp.user_id for gp in players] + [user_id]
    await _notify_room(redis, room.id, notify_ids, room.version)
    return await _room_out(db, urls, room, user_id)


async def get_room(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
) -> GameRoomOut:
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.id == room_id).with_for_update()
    )
    if room is None:
        raise not_found("room_not_found", "That game room doesn't exist.")
    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    me = next((p for p in players if p.user_id == user_id), None)
    if me is None:
        # Allow viewing waiting room only if invited
        invited = await db.scalar(
            select(CampusGameInvite.id).where(
                CampusGameInvite.room_id == room.id,
                CampusGameInvite.to_user_id == user_id,
                CampusGameInvite.status == "pending",
            )
        )
        if invited is None:
            raise not_found("room_not_found", "That game room isn't available.")
        return await _room_out(db, urls, room, user_id)

    me.connected = True
    me.last_seen_at = datetime.now(UTC)

    changed, scores, winner, is_draw = _sync_room_timer(room)
    if (changed and winner is not None) or (changed and room.state_json.get("phase") == "finished"):
        await _finalize_match(db, room, players, scores, winner, is_draw)
    await db.commit()
    if changed:
        await _notify_room(redis, room.id, [p.user_id for p in players], room.version)
    return await _room_out(db, urls, room, user_id)


async def start_room(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
) -> GameRoomOut:
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.id == room_id).with_for_update()
    )
    if room is None:
        raise not_found("room_not_found", "Room not found.")
    if room.host_user_id != user_id:
        raise forbidden("host_only", "Only the host can start the match.")
    if room.status != "waiting":
        raise conflict("already_started", "This match has already started.")

    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    if len(players) < 2:
        raise unprocessable("need_more_players", "Wait for at least one more player to join.")

    player_ids = [str(p.user_id) for p in players]
    now = datetime.now(UTC)
    if room.game_type == "ludo":
        room.state_json = ludo.init_state(player_ids)
    elif room.game_type == "chess":
        room.state_json = chess.init_state(player_ids)
    elif room.game_type == "quiz_battle":
        room.state_json = quiz.init_state(player_ids, now=now)
    elif room.game_type == "word_battle":
        room.state_json = word.init_state(player_ids, now=now)

    room.status = "playing"
    room.started_at = now
    room.updated_at = now
    room.version += 1

    # Expire remaining pending invites for this room once play starts
    pending_invites = (
        await db.scalars(
            select(CampusGameInvite).where(
                CampusGameInvite.room_id == room.id, CampusGameInvite.status == "pending"
            )
        )
    ).all()
    for inv in pending_invites:
        inv.status = "expired"

    await db.commit()
    await _notify_room(redis, room.id, [p.user_id for p in players], room.version)
    return await _room_out(db, urls, room, user_id)


async def perform_action(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    limiter: RateLimiter,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
    action: str,
    payload: dict[str, Any],
) -> GameRoomOut:
    await limiter.hit(ACTION_LIMIT, str(user_id))
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.id == room_id).with_for_update()
    )
    if room is None:
        raise not_found("room_not_found", "Room not found.")
    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    me = next((p for p in players if p.user_id == user_id), None)
    if me is None:
        raise not_found("not_in_room", "You are not seated in this room.")
    if room.status != "playing":
        raise conflict("game_not_playing", "This match is not currently in progress.")

    now = datetime.now(UTC)
    me.connected = True
    me.last_seen_at = now

    if action == "sync":
        changed, scores, winner, is_draw = _sync_room_timer(room)
        if changed and room.state_json.get("phase") == "finished":
            await _finalize_match(db, room, players, scores, winner, is_draw)
        await db.commit()
        if changed:
            await _notify_room(redis, room.id, [p.user_id for p in players], room.version)
        return await _room_out(db, urls, room, user_id)

    try:
        action_scores: dict[str, int]
        action_winner: str | None
        is_draw = False
        finished = False

        if room.game_type == "ludo":
            new_state, action_scores, action_winner = ludo.apply_action(
                room.state_json, str(user_id), action, payload
            )
            finished = new_state.get("phase") == "finished"
        elif room.game_type == "chess":
            new_state, action_scores, action_winner, is_draw = chess.apply_action(
                room.state_json, str(user_id), action, payload
            )
            finished = new_state.get("status") != "playing"
        elif room.game_type == "quiz_battle":
            new_state, action_scores, action_winner, is_draw = quiz.apply_action(
                room.state_json, str(user_id), action, payload, now=now
            )
            finished = new_state.get("phase") == "finished"
        elif room.game_type == "word_battle":
            new_state, action_scores, action_winner, is_draw = word.apply_action(
                room.state_json, str(user_id), action, payload, now=now
            )
            finished = new_state.get("phase") == "finished"
        else:
            raise unprocessable("unsupported_game", "Unsupported game type.")
    except GameRuleError as exc:
        raise unprocessable(exc.code, exc.message) from exc

    room.state_json = new_state
    room.version += 1
    room.updated_at = now
    for gp in players:
        if str(gp.user_id) in action_scores:
            gp.score = int(action_scores[str(gp.user_id)])

    if finished:
        await _finalize_match(db, room, players, action_scores, action_winner, is_draw)

    await db.commit()
    await _notify_room(redis, room.id, [p.user_id for p in players], room.version)
    return await _room_out(db, urls, room, user_id)


async def leave_room(
    db: AsyncSession,
    redis: Redis,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
) -> None:
    room = await db.scalar(
        select(CampusGameRoom).where(CampusGameRoom.id == room_id).with_for_update()
    )
    if room is None:
        raise not_found("room_not_found", "Room not found.")
    players = list(
        (
            await db.scalars(
                select(CampusGamePlayer)
                .where(CampusGamePlayer.room_id == room.id)
                .order_by(CampusGamePlayer.seat)
            )
        ).all()
    )
    me = next((p for p in players if p.user_id == user_id), None)
    if me is None:
        return

    now = datetime.now(UTC)
    notify_ids = [p.user_id for p in players]

    if room.status == "waiting":
        await db.delete(me)
        remaining = [p for p in players if p.user_id != user_id]
        if not remaining:
            room.status = "cancelled"
            room.ended_at = now
        elif room.host_user_id == user_id:
            room.host_user_id = remaining[0].user_id
        room.version += 1
        room.updated_at = now
        await db.commit()
        await _notify_room(redis, room.id, notify_ids, room.version)
        return

    if room.status == "playing":
        # Forfeit via game engine
        if room.game_type == "ludo":
            new_state, scores, winner = ludo.apply_action(
                room.state_json, str(user_id), "forfeit", {}
            )
            finished = new_state.get("phase") == "finished"
            is_draw = False
        elif room.game_type == "chess":
            new_state, scores, winner, is_draw = chess.apply_action(
                room.state_json, str(user_id), "forfeit", {}
            )
            finished = new_state.get("status") != "playing"
        elif room.game_type == "quiz_battle":
            new_state, scores, winner, is_draw = quiz.apply_action(
                room.state_json, str(user_id), "forfeit", {}, now=now
            )
            finished = new_state.get("phase") == "finished"
        else:
            new_state, scores, winner, is_draw = word.apply_action(
                room.state_json, str(user_id), "forfeit", {}, now=now
            )
            finished = new_state.get("phase") == "finished"

        me.result = "forfeit"
        room.state_json = new_state
        room.version += 1
        room.updated_at = now
        if finished:
            await _finalize_match(db, room, players, scores, winner, is_draw)
        await db.commit()
        await _notify_room(redis, room.id, notify_ids, room.version)


# --- invitations -------------------------------------------------------------------------------


async def send_invite(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    limiter: RateLimiter,
    from_user_id: uuid.UUID,
    room_id: uuid.UUID,
    to_public_id: uuid.UUID,
) -> CampusGameInviteOut:
    await require_profile(db, from_user_id)
    await limiter.hit(INVITE_LIMIT, str(from_user_id))

    target_profile = await db.scalar(select(Profile).where(Profile.public_id == to_public_id))
    if target_profile is None:
        raise not_found("player_not_found", "Player not found.")
    to_user_id = target_profile.user_id
    if not await can_interact(db, from_user_id, to_user_id):
        raise not_found("player_not_found", "Player not found.")

    room = await db.get(CampusGameRoom, room_id)
    if room is None or room.status != "waiting":
        raise not_found("room_not_found", "That waiting room is no longer open.")

    is_seated = await db.get(CampusGamePlayer, (room.id, from_user_id))
    if is_seated is None:
        raise forbidden("not_in_room", "Join the room before inviting friends.")

    already_in = await db.get(CampusGamePlayer, (room.id, to_user_id))
    if already_in is not None:
        raise conflict("already_in_room", "They are already in this room.")

    now = datetime.now(UTC)
    existing = await db.scalar(
        select(CampusGameInvite).where(
            CampusGameInvite.room_id == room.id,
            CampusGameInvite.to_user_id == to_user_id,
            CampusGameInvite.status == "pending",
            CampusGameInvite.expires_at > now,
        )
    )
    if existing is not None:
        raise conflict("invite_pending", "An invitation is already waiting for them.")

    inv = CampusGameInvite(
        id=uuid7(),
        room_id=room.id,
        from_user_id=from_user_id,
        to_user_id=to_user_id,
        status="pending",
        expires_at=now + INVITE_TTL,
        created_at=now,
        updated_at=now,
    )
    db.add(inv)
    await db.commit()

    _, c_map = await _profiles_map(db, urls, [from_user_id, to_user_id])
    out = CampusGameInviteOut(
        id=inv.id,
        room_id=room.id,
        room_code=room.room_code,
        game_type=room.game_type,  # type: ignore[arg-type]
        from_person=c_map[from_user_id],
        to_person=c_map[to_user_id],
        status="pending",
        expires_at=inv.expires_at,
        created_at=inv.created_at,
    )
    with suppress(Exception):
        await to_users(
            redis,
            [to_user_id],
            event(
                "campus_game:invite",
                invite=out.model_dump(mode="json", by_alias=True),
            ),
        )
    return out


async def quick_invite(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    limiter: RateLimiter,
    from_user_id: uuid.UUID,
    college_id: uuid.UUID,
    game_type: GameType,
    to_public_id: uuid.UUID,
) -> GameRoomOut:
    return await create_room(
        db,
        redis,
        urls,
        limiter,
        from_user_id,
        college_id,
        CreateRoomIn(
            game_type=game_type,
            visibility="friends",
            max_players=4 if game_type in ("ludo", "word_battle") else 2,
            invite_public_id=to_public_id,
        ),
    )


async def accept_invite(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    invite_id: uuid.UUID,
) -> GameRoomOut:
    inv = await db.scalar(
        select(CampusGameInvite).where(CampusGameInvite.id == invite_id).with_for_update()
    )
    if inv is None or inv.to_user_id != user_id:
        raise gone("invite_expired", "That invitation is no longer available.")
    now = datetime.now(UTC)
    if inv.status != "pending" or inv.expires_at <= now:
        if inv.status == "pending":
            inv.status = "expired"
            await db.commit()
        raise gone("invite_expired", "That invitation has expired.")
    if not await can_interact(db, inv.from_user_id, inv.to_user_id):
        raise gone("invite_expired", "That invitation is no longer available.")

    inv.status = "accepted"
    inv.updated_at = now
    room_out = await join_room_by_id(db, redis, urls, user_id, college_id, inv.room_id)
    with suppress(Exception):
        await to_users(
            redis,
            [inv.from_user_id],
            event("campus_game:invite:accepted", inviteId=str(inv.id), roomId=str(inv.room_id)),
        )
    return room_out


async def decline_invite(
    db: AsyncSession,
    redis: Redis,
    user_id: uuid.UUID,
    invite_id: uuid.UUID,
) -> None:
    inv = await db.scalar(
        select(CampusGameInvite).where(CampusGameInvite.id == invite_id).with_for_update()
    )
    if inv is None or inv.to_user_id != user_id or inv.status != "pending":
        raise gone("invite_expired", "That invitation is no longer available.")
    inv.status = "declined"
    inv.updated_at = datetime.now(UTC)
    await db.commit()
    with suppress(Exception):
        await to_users(
            redis,
            [inv.from_user_id],
            event("campus_game:invite:declined", inviteId=str(inv.id), roomId=str(inv.room_id)),
        )


# --- lobby, leaderboard & profiles -------------------------------------------------------------


async def _recent_matches(
    db: AsyncSession, urls: MediaUrls, target_user_id: uuid.UUID, viewer_id: uuid.UUID
) -> list[RecentMatchOut]:
    rows = (
        await db.execute(
            select(CampusGameRoom, CampusGamePlayer)
            .join(CampusGamePlayer, CampusGamePlayer.room_id == CampusGameRoom.id)
            .where(
                CampusGamePlayer.user_id == target_user_id,
                CampusGameRoom.status == "finished",
            )
            .order_by(desc(CampusGameRoom.ended_at))
            .limit(12)
        )
    ).all()
    if not rows:
        return []

    room_ids = [r[0].id for r in rows]
    all_players = (
        await db.scalars(select(CampusGamePlayer).where(CampusGamePlayer.room_id.in_(room_ids)))
    ).all()
    by_room: dict[uuid.UUID, list[uuid.UUID]] = {}
    opp_ids: list[uuid.UUID] = []
    for gp in all_players:
        if gp.user_id != target_user_id:
            by_room.setdefault(gp.room_id, []).append(gp.user_id)
            opp_ids.append(gp.user_id)

    _, c_map = await _profiles_map(db, urls, opp_ids)
    out: list[RecentMatchOut] = []
    for room, gp in rows:
        opps = [c_map[uid] for uid in by_room.get(room.id, []) if uid in c_map]
        out.append(
            RecentMatchOut(
                room_id=room.id,
                game_type=room.game_type,
                result=gp.result,
                score=gp.score,
                opponents=opps,
                ended_at=room.ended_at,
            )
        )
    return out


async def get_lobby(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
) -> GamesLobbyOut:
    await require_profile(db, user_id)
    await cleanup_stale_rooms(db)
    now = datetime.now(UTC)

    my_stats_row = await db.get(CampusGameStats, user_id)

    # Active room (for reconnection)
    active_row = (
        await db.execute(
            select(CampusGameRoom)
            .join(CampusGamePlayer, CampusGamePlayer.room_id == CampusGameRoom.id)
            .where(
                CampusGamePlayer.user_id == user_id,
                CampusGameRoom.status.in_(["waiting", "playing"]),
            )
            .order_by(desc(CampusGameRoom.updated_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    active_room = (
        ActiveRoomRefOut(
            room_id=active_row.id,
            room_code=active_row.room_code,
            game_type=active_row.game_type,  # type: ignore[arg-type]
            status=active_row.status,  # type: ignore[arg-type]
        )
        if active_row
        else None
    )

    # Friends (accepted matches) + online presence
    matches = (
        await db.scalars(
            select(Match).where(
                Match.status == MatchStatus.ACTIVE,
                or_(Match.user_low_id == user_id, Match.user_high_id == user_id),
            )
        )
    ).all()
    friend_duos: list[tuple[uuid.UUID, uuid.UUID]] = []
    for m in matches:
        other = m.user_high_id if m.user_low_id == user_id else m.user_low_id
        friend_duos.append((other, m.id))

    # Filter friends by interaction policy & collect presence
    usable_friends: list[tuple[uuid.UUID, uuid.UUID]] = []
    for fid, duo_id in friend_duos:
        if await can_interact(db, user_id, fid):
            usable_friends.append((fid, duo_id))
    presence_map = await PresenceStore(redis).online_states([f for f, _ in usable_friends])

    # Invitations (incoming & outgoing)
    inv_rows = (
        await db.execute(
            select(CampusGameInvite, CampusGameRoom)
            .join(CampusGameRoom, CampusGameRoom.id == CampusGameInvite.room_id)
            .where(
                CampusGameInvite.status == "pending",
                CampusGameInvite.expires_at > now,
                CampusGameRoom.status == "waiting",
                or_(
                    CampusGameInvite.to_user_id == user_id,
                    CampusGameInvite.from_user_id == user_id,
                ),
            )
            .order_by(desc(CampusGameInvite.created_at))
        )
    ).all()

    # Open campus/friends rooms
    friend_id_set = {f for f, _ in usable_friends}
    open_candidates = (
        await db.scalars(
            select(CampusGameRoom)
            .where(
                CampusGameRoom.college_id == college_id,
                CampusGameRoom.status == "waiting",
                CampusGameRoom.visibility.in_(["campus", "friends"]),
            )
            .order_by(desc(CampusGameRoom.created_at))
            .limit(20)
        )
    ).all()
    open_ids = [r.id for r in open_candidates]
    room_counts: dict[uuid.UUID, int] = (
        {
            r_id: int(cnt)
            for r_id, cnt in (
                await db.execute(
                    select(CampusGamePlayer.room_id, func.count(CampusGamePlayer.user_id))
                    .where(CampusGamePlayer.room_id.in_(open_ids))
                    .group_by(CampusGamePlayer.room_id)
                )
            ).all()
        }
        if open_ids
        else {}
    )

    # Leaderboard (same campus, usable accounts, not blocked)
    lb_rows = (
        await db.scalars(
            select(CampusGameStats)
            .join(User, User.id == CampusGameStats.user_id)
            .where(
                CampusGameStats.college_id == college_id,
                account_usable(),
                not_blocked_between(user_id, CampusGameStats.user_id),
            )
            .order_by(desc(CampusGameStats.total_points), desc(CampusGameStats.wins))
            .limit(20)
        )
    ).all()

    # Collect all user IDs to load profiles & photos in one batch
    all_uids: list[uuid.UUID] = [f for f, _ in usable_friends]
    all_uids.extend(r.host_user_id for r in open_candidates)
    all_uids.extend(s.user_id for s in lb_rows)
    for inv, _ in inv_rows:
        all_uids.extend([inv.from_user_id, inv.to_user_id])
    _, c_map = await _profiles_map(db, urls, all_uids)

    friends_online: list[FriendOnlineOut] = []
    for fid, duo_id in usable_friends:
        person = c_map.get(fid)
        if person is None:
            continue
        state_val: PresenceLabel = presence_map.get(fid, "offline")  # type: ignore[assignment]
        friends_online.append(FriendOnlineOut(person=person, presence=state_val, duo_id=duo_id))
    # Online friends first
    order = {"online": 0, "away": 1, "offline": 2}
    friends_online.sort(key=lambda f: (order[f.presence], f.person.name))

    incoming_invites: list[CampusGameInviteOut] = []
    outgoing_invites: list[CampusGameInviteOut] = []
    for inv, rm in inv_rows:
        fp = c_map.get(inv.from_user_id)
        tp = c_map.get(inv.to_user_id)
        if fp is None or tp is None:
            continue
        if not await can_interact(db, inv.from_user_id, inv.to_user_id):
            continue
        dto = CampusGameInviteOut(
            id=inv.id,
            room_id=rm.id,
            room_code=rm.room_code,
            game_type=rm.game_type,
            from_person=fp,
            to_person=tp,
            status=inv.status,
            expires_at=inv.expires_at,
            created_at=inv.created_at,
        )
        if inv.to_user_id == user_id:
            incoming_invites.append(dto)
        else:
            outgoing_invites.append(dto)

    open_rooms: list[OpenRoomSummaryOut] = []
    for rm in open_candidates:
        if (
            rm.visibility == "friends"
            and rm.host_user_id not in friend_id_set
            and rm.host_user_id != user_id
        ):
            continue
        host_person = c_map.get(rm.host_user_id)
        if host_person is None:
            continue
        if rm.host_user_id != user_id and not await can_interact(db, user_id, rm.host_user_id):
            continue
        # Respect reported users
        reported = await db.scalar(
            select(Report.id).where(
                Report.reporter_id == user_id, Report.subject_user_id == rm.host_user_id
            )
        )
        if reported is not None:
            continue
        count = int(room_counts.get(rm.id, 1))
        if count >= rm.max_players:
            continue
        open_rooms.append(
            OpenRoomSummaryOut(
                id=rm.id,
                room_code=rm.room_code,
                game_type=rm.game_type,  # type: ignore[arg-type]
                visibility=rm.visibility,  # type: ignore[arg-type]
                host=host_person,
                player_count=count,
                max_players=rm.max_players,
                created_at=rm.created_at,
            )
        )

    leaderboard: list[LeaderboardEntryOut] = []
    my_rank: int | None = None
    for idx, st in enumerate(lb_rows, start=1):
        person = c_map.get(st.user_id)
        if person is None:
            continue
        if st.user_id == user_id:
            my_rank = idx
        leaderboard.append(
            LeaderboardEntryOut(
                rank=idx,
                person=person,
                wins=st.wins,
                games_played=st.games_played,
                total_points=st.total_points,
                current_streak=st.current_streak,
                is_me=st.user_id == user_id,
            )
        )

    recent_matches = await _recent_matches(db, urls, user_id, user_id)

    return GamesLobbyOut(
        stats=_stats_out(my_stats_row),
        active_room=active_room,
        friends_online=friends_online,
        incoming_invites=incoming_invites,
        outgoing_invites=outgoing_invites,
        open_rooms=open_rooms,
        recent_matches=recent_matches,
        leaderboard=leaderboard,
        my_rank=my_rank,
    )


async def get_player_profile(
    db: AsyncSession,
    urls: MediaUrls,
    viewer_id: uuid.UUID,
    college_id: uuid.UUID,
    public_id: uuid.UUID,
) -> PlayerGameProfileOut:
    await require_profile(db, viewer_id)
    profile = await db.scalar(select(Profile).where(Profile.public_id == public_id))
    if profile is None or profile.college_id != college_id:
        raise not_found("player_not_found", "Player not found.")
    if profile.user_id != viewer_id and not await can_interact(db, viewer_id, profile.user_id):
        raise not_found("player_not_found", "Player not found.")
    _, c_map = await _profiles_map(db, urls, [profile.user_id])
    stats_row = await db.get(CampusGameStats, profile.user_id)
    recent = await _recent_matches(db, urls, profile.user_id, viewer_id)
    return PlayerGameProfileOut(
        person=c_map[profile.user_id],
        stats=_stats_out(stats_row),
        recent_matches=recent,
    )
