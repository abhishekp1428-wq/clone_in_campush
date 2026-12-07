"""Song search and playback for the Duo Music Room, under ``/v1/listen``.

Backed by Epidemic Sound (``provider``), which is licensed for local prototyping only:
every call is refused on a deployed server until a commercial agreement is in place,
and the Music Room then keeps to its own catalogue."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.core.deps import RedisDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, AppError
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import RateLimiterDep
from app.modules.listen import provider
from app.modules.listen.schemas import ListenSearchResponse, ListenStatus, TrackStreamOut
from app.modules.verification.deps import CurrentStudentDep

SEARCH_LIMIT = Limit("listen_search", 30, 60)
STREAM_LIMIT = Limit("listen_stream", 30, 60)

router = APIRouter(
    prefix="/listen",
    tags=["listen"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "/status",
    response_model=ListenStatus,
    summary="Whether song search can be used here",
)
async def get_status(student: CurrentStudentDep, settings: SettingsDep) -> ListenStatus:
    try:
        provider.ensure_music_allowed(settings)
    except AppError:
        return ListenStatus(available=False)
    return ListenStatus(available=True)


@router.get(
    "/tracks/search",
    response_model=ListenSearchResponse,
    summary="Search real Epidemic Sound preview tracks (local prototype)",
)
async def search_tracks(
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
    q: str = Query(min_length=1, max_length=120),
    limit: int = Query(default=12, ge=1, le=25),
) -> ListenSearchResponse:
    await limiter.hit(SEARCH_LIMIT, str(student.user.id))
    tracks = await provider.search_tracks(
        redis,
        settings,
        query=q,
        partner_user_id=student.user.id,
        limit=limit,
    )
    return ListenSearchResponse(
        tracks=tracks,
        local_prototype_only=True,
        licensing_note=provider.LOCAL_PROTOTYPE_NOTE,
    )


@router.get(
    "/tracks/{track_id}/stream",
    response_model=TrackStreamOut,
    summary="Resolve a real Epidemic Sound preview stream URL for playback",
)
async def get_track_stream(
    track_id: Annotated[str, Path(pattern=provider.TRACK_ID_PATTERN)],
    student: CurrentStudentDep,
    redis: RedisDep,
    settings: SettingsDep,
    limiter: RateLimiterDep,
) -> TrackStreamOut:
    await limiter.hit(STREAM_LIMIT, str(student.user.id))
    return await provider.get_stream_url(
        redis,
        settings,
        track_id=track_id,
        partner_user_id=student.user.id,
    )
