"""HTTP routes for the Campus feed and the quick games played from it.

Every endpoint needs a signed-in, college-verified student who passed the live
check. Reporting a post goes through ``POST /v1/reports`` (subject ``post``).
"""

from __future__ import annotations

import asyncio
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import RedisDep, SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.logging import get_logger
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.campus import games, music, service
from app.modules.campus.music_client import MusicEngineClient
from app.modules.campus.music_sections import MUSIC_BROWSE_SECTIONS, MUSIC_BROWSE_TRACK_LIMIT
from app.modules.campus.schemas import (
    CampusFeedOut,
    CampusLikeOut,
    CampusMusicBrowseOut,
    CampusMusicBrowseSectionOut,
    CampusPostCreate,
    CampusPostOut,
    CampusSongOut,
    CampusSongPlaybackOut,
    CampusSongResolveIn,
    CampusSongSearchItemOut,
    CampusSongSearchOut,
    CurrentGameOut,
    GameInviteCreate,
    GameInviteOut,
    GameOut,
    GamePickIn,
    MusicCatalogueOut,
    MusicOut,
    PostViewersOut,
)
from app.modules.likes.service import effective_plan
from app.modules.media import service as media
from app.modules.media.deps import MediaUrlsDep, StorageDep
from app.modules.verification.deps import CurrentStudentDep

log = get_logger(__name__)

MUSIC_SEARCH_LIMIT = Limit("campus_music_search", 30, 60)
MUSIC_PLAYBACK_LIMIT = Limit("campus_music_playback", 60, 60)
MUSIC_BROWSE_LIMIT = Limit("campus_music_browse", 10, 60)
MUSIC_BROWSE_CACHE_SECONDS = 60 * 60
MUSIC_BROWSE_SECTION_DELAY_SECONDS = 1.0
_music_browse_cache: CampusMusicBrowseOut | None = None
_music_browse_cache_expires_at = 0.0
_music_browse_lock = asyncio.Lock()


def get_music_engine_client(settings: SettingsDep) -> MusicEngineClient:
    return MusicEngineClient(settings)


MusicEngineDep = Annotated[MusicEngineClient, Depends(get_music_engine_client)]

router = APIRouter(
    prefix="/campus",
    tags=["campus"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


def _viewer(student: CurrentStudentDep) -> service.Viewer:
    return service.Viewer(user_id=student.user.id, college_id=student.college.id)


@router.get(
    "/feed",
    response_model=CampusFeedOut,
    summary="Posts from the student's campus, newest first (each lasts a day)",
)
async def get_feed(
    student: CurrentStudentDep,
    db: SessionDep,
    urls: MediaUrlsDep,
    storage: StorageDep,
    cursor: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=service.FEED_PAGE, ge=1, le=50),
) -> CampusFeedOut:
    return await service.feed(db, urls, storage, student.user.id, student.college.id, cursor, limit)


@router.put(
    "/posts/{post_id}/view",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Record that this student watched a post (the author is the only one told)",
)
async def mark_watched(post_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep) -> None:
    await service.watched(db, student.user.id, student.college.id, post_id)


@router.get(
    "/posts/{post_id}/viewers",
    response_model=PostViewersOut,
    summary="Who watched your post: the count for everyone, the names on a paid plan",
)
async def post_viewers(
    post_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    urls: MediaUrlsDep,
) -> PostViewersOut:
    plan = await effective_plan(db, student.user.id, datetime.now(UTC))
    show_names = not plan.is_default
    total, people = await service.viewers(db, urls, student.user.id, post_id, show_names=show_names)
    return PostViewersOut(total=total, people=people, names_shown=show_names)


@router.get(
    "/music",
    response_model=MusicCatalogueOut,
    summary="Music a post can be set to (empty until an operator licenses some)",
)
async def music_catalogue(
    student: CurrentStudentDep, db: SessionDep, storage: StorageDep
) -> MusicCatalogueOut:
    # Empty is a real answer: with nothing licensed, the app shows no music
    # button rather than offering a feature with nothing behind it.
    tracks = await music.catalogue(db)
    return MusicCatalogueOut(
        tracks=[
            MusicOut(
                id=track.id,
                title=track.title,
                artist=track.artist,
                url=music.playable_url(storage, track),
                duration_ms=track.duration_ms,
            )
            for track in tracks
        ]
    )


@router.get(
    "/music/browse",
    response_model=CampusMusicBrowseOut,
    summary="Browse curated music sections for a Campus post",
)
async def browse_post_songs(
    student: CurrentStudentDep,
    limiter: RateLimiterDep,
    engine: MusicEngineDep,
) -> CampusMusicBrowseOut:
    global _music_browse_cache, _music_browse_cache_expires_at

    await limiter.hit(MUSIC_BROWSE_LIMIT, str(student.user.id))
    now = time.monotonic()
    if _music_browse_cache is not None and now < _music_browse_cache_expires_at:
        return _music_browse_cache.model_copy(deep=True)

    async with _music_browse_lock:
        now = time.monotonic()
        if _music_browse_cache is not None and now < _music_browse_cache_expires_at:
            return _music_browse_cache.model_copy(deep=True)

        sections: list[CampusMusicBrowseSectionOut] = []
        for index, section in enumerate(MUSIC_BROWSE_SECTIONS):
            if index:
                await asyncio.sleep(MUSIC_BROWSE_SECTION_DELAY_SECONDS)
            try:
                songs = await engine.search(section.query, user_id=str(student.user.id))
            except Exception as exc:
                # One provider/query failure should not hide the other sections.
                log.warning(
                    "campus_music_browse_section_failed",
                    section_id=section.id,
                    error_type=type(exc).__name__,
                )
                continue
            sections.append(
                CampusMusicBrowseSectionOut(
                    id=section.id,
                    title=section.title,
                    tracks=[
                        CampusSongSearchItemOut(
                            source=song.source,
                            id=song.id,
                            title=song.title,
                            artist=song.artist,
                            artwork_url=song.artwork_url,
                            link=song.link,
                            preview_url=song.preview_url,
                        )
                        for song in songs[:MUSIC_BROWSE_TRACK_LIMIT]
                    ],
                )
            )

        _music_browse_cache = CampusMusicBrowseOut(sections=sections)
        _music_browse_cache_expires_at = time.monotonic() + MUSIC_BROWSE_CACHE_SECONDS
        return _music_browse_cache.model_copy(deep=True)


@router.get(
    "/music/search",
    response_model=CampusSongSearchOut,
    summary="Search the temporary five-song Campus post picker",
)
async def search_post_songs(
    student: CurrentStudentDep,
    limiter: RateLimiterDep,
    engine: MusicEngineDep,
    q: str = Query(default="", max_length=100),
) -> CampusSongSearchOut:
    await limiter.hit(MUSIC_SEARCH_LIMIT, str(student.user.id))
    songs = await engine.search(q, user_id=str(student.user.id))
    return CampusSongSearchOut(
        songs=[
            CampusSongSearchItemOut(
                source=song.source,
                id=song.id,
                title=song.title,
                artist=song.artist,
                artwork_url=song.artwork_url,
                link=song.link,
                preview_url=song.preview_url,
            )
            for song in songs
        ]
    )


@router.post("/music/resolve", response_model=CampusSongOut)
async def resolve_post_song(
    body: CampusSongResolveIn,
    student: CurrentStudentDep,
    limiter: RateLimiterDep,
    engine: MusicEngineDep,
) -> CampusSongOut:
    await limiter.hit(MUSIC_SEARCH_LIMIT, str(student.user.id))
    song = await engine.resolve(body.source, body.id, user_id=str(student.user.id))
    return CampusSongOut(
        source=song.source,
        id=song.id,
        title=song.title,
        artist=song.artist,
        artwork_url=song.artwork_url,
        link=song.link,
    )


@router.post(
    "/posts",
    response_model=CampusPostOut,
    status_code=status.HTTP_201_CREATED,
    summary="Post a processed photo (uploaded with purpose campus_post) to the feed",
)
async def create_post(
    body: CampusPostCreate,
    student: CurrentStudentDep,
    db: SessionDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
    storage: StorageDep,
    engine: MusicEngineDep,
) -> CampusPostOut:
    song = None
    start_sec = 0
    if body.song is not None:
        await limiter.hit(MUSIC_SEARCH_LIMIT, str(student.user.id))
        song = await engine.resolve(body.song.source, body.song.id, user_id=str(student.user.id))
        start_sec = body.song.start_sec
    return await service.create_post(
        db,
        urls,
        storage,
        limiter,
        _viewer(student),
        body.media_asset_id,
        body.caption,
        ip_hash,
        body.music_track_id,
        body.music_start_ms,
        song,
        start_sec,
    )


@router.get("/music/{post_id}/playback", response_model=CampusSongPlaybackOut)
async def get_post_music_playback(
    post_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
    engine: MusicEngineDep,
) -> CampusSongPlaybackOut:
    post = await service.visible_post(db, student.user.id, student.college.id, post_id)
    if post.music_source not in ("itunes", "youtube") or post.music_id is None:
        raise service.post_not_found()
    start_sec = post.music_start_sec or 0
    end_sec = start_sec + 30
    if post.music_source == "youtube":
        return CampusSongPlaybackOut(
            source="youtube", youtube_id=post.music_id, start_sec=start_sec, end_sec=end_sec
        )

    await limiter.hit(MUSIC_PLAYBACK_LIMIT, str(student.user.id))
    song = await engine.resolve("itunes", post.music_id, user_id=str(student.user.id))
    if song.preview_url is None:
        from app.core.errors import service_unavailable

        raise service_unavailable(
            "music_preview_unavailable", "This Apple Music preview is temporarily unavailable."
        )
    return CampusSongPlaybackOut(
        source="itunes",
        preview_url=song.preview_url,
        start_sec=start_sec,
        end_sec=end_sec,
    )


@router.delete(
    "/posts/{post_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete one of your posts (its photo is deleted with it)",
)
async def delete_post(
    post_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    storage: StorageDep,
    ip_hash: IpHashDep,
) -> None:
    asset = await service.delete_post(db, student.user.id, post_id, ip_hash)
    if asset is not None:
        await media.purge(db, storage, [asset])


@router.put(
    "/posts/{post_id}/like",
    response_model=CampusLikeOut,
    summary="Like a post (only its author sees how many did)",
)
async def like_post(
    post_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
) -> CampusLikeOut:
    return await service.set_like(db, redis, limiter, _viewer(student), post_id, liked=True)


@router.delete(
    "/posts/{post_id}/like",
    response_model=CampusLikeOut,
    summary="Take back a like",
)
async def unlike_post(
    post_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
) -> CampusLikeOut:
    return await service.set_like(db, redis, limiter, _viewer(student), post_id, liked=False)


# --- games ------------------------------------------------------------------------------------


@router.post(
    "/games/invites",
    response_model=GameInviteOut,
    status_code=status.HTTP_201_CREATED,
    summary="Ask a post's author to play This or That (they have a minute to accept)",
)
async def invite(
    body: GameInviteCreate,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
    limiter: RateLimiterDep,
) -> GameInviteOut:
    return await games.invite(db, redis, urls, limiter, _viewer(student), body.post_id)


@router.post(
    "/games/invites/{invite_id}/accept",
    response_model=GameOut,
    summary="Accept an invitation: the game starts for both",
)
async def accept_invite(
    invite_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameOut:
    return await games.accept(db, redis, urls, student.user.id, invite_id)


@router.post(
    "/games/invites/{invite_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Say no to an invitation",
)
async def decline_invite(invite_id: uuid.UUID, student: CurrentStudentDep, redis: RedisDep) -> None:
    await games.decline(redis, student.user.id, invite_id)


@router.delete(
    "/games/invites/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Withdraw an invitation you sent",
)
async def cancel_invite(invite_id: uuid.UUID, student: CurrentStudentDep, redis: RedisDep) -> None:
    await games.cancel(redis, student.user.id, invite_id)


@router.get(
    "/games/current",
    response_model=CurrentGameOut,
    summary="The game you are still in, if any",
)
async def current_game(student: CurrentStudentDep, redis: RedisDep) -> CurrentGameOut:
    return CurrentGameOut(game_id=await games.current(redis, student.user.id))


@router.get(
    "/games/{game_id}",
    response_model=GameOut,
    summary="A game as you see it (it exists for a few minutes and is never saved)",
)
async def get_game(
    game_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameOut:
    return await games.state(db, redis, urls, student.user.id, game_id)


@router.post(
    "/games/{game_id}/picks",
    response_model=GameOut,
    summary="Pick an option for the round being played (a pick is final)",
)
async def pick(
    game_id: uuid.UUID,
    body: GamePickIn,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    urls: MediaUrlsDep,
) -> GameOut:
    return await games.pick(db, redis, urls, student.user.id, game_id, body.round, body.choice)


@router.post(
    "/games/{game_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Leave a game (it ends for both)",
)
async def leave_game(game_id: uuid.UUID, student: CurrentStudentDep, redis: RedisDep) -> None:
    await games.leave(redis, student.user.id, game_id)
