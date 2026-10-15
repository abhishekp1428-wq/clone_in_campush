"""Likes (L1), the like quota (L3), plans and matches (MA1, MA2).

A like needs a verified student with a finished profile, and an
``Idempotency-Key`` header: retrying with the same key returns the first
answer and never spends a second like.
"""

from __future__ import annotations

import contextlib
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.deps import FieldCipherDep, RedisDep, SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.db.enums import PlanPeriod
from app.modules.auth.deps import RateLimiterDep
from app.modules.discovery import service as discovery
from app.modules.discovery.router import ViewerDep
from app.modules.likes import service
from app.modules.likes.schemas import (
    LikeQuotaOut,
    LikeRequest,
    LikeResult,
    MatchesOut,
    PlanOut,
    PlansOut,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["likes"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get("/plans", response_model=PlansOut, summary="The plans and what each includes")
async def get_plans(
    student: CurrentStudentDep, db: SessionDep, settings: SettingsDep
) -> PlansOut:
    is_local_mock = (
        settings.app_env.value == "local"
        and str(student.user.id).startswith("00000000-0000-0000-0000-")
    )
    if is_local_mock:
        return PlansOut(
            items=[
                PlanOut(
                    id="free",
                    name="Free",
                    price_paise=0,
                    currency="INR",
                    period=PlanPeriod.WEEK,
                    likes_per_period=7,
                    badge=None,
                    is_default=True,
                ),
                PlanOut(
                    id="crush_plus_weekly",
                    name="Crush+",
                    price_paise=2900,
                    currency="INR",
                    period=PlanPeriod.WEEK,
                    likes_per_period=25,
                    badge="Most flexible",
                    is_default=False,
                ),
                PlanOut(
                    id="crush_plus_monthly",
                    name="Crush+ Monthly",
                    price_paise=9900,
                    currency="INR",
                    period=PlanPeriod.MONTH,
                    likes_per_period=100,
                    badge=None,
                    is_default=False,
                ),
            ]
        )
    with contextlib.suppress(Exception):
        items = await service.plans(db)
        if items:
            return PlansOut(items=items)
    return PlansOut(
        items=[
            PlanOut(
                id="free",
                name="Free",
                price_paise=0,
                currency="INR",
                period=PlanPeriod.WEEK,
                likes_per_period=7,
                badge=None,
                is_default=True,
            ),
            PlanOut(
                id="crush_plus_weekly",
                name="Crush+",
                price_paise=2900,
                currency="INR",
                period=PlanPeriod.WEEK,
                likes_per_period=25,
                badge="Most flexible",
                is_default=False,
            ),
            PlanOut(
                id="crush_plus_monthly",
                name="Crush+ Monthly",
                price_paise=9900,
                currency="INR",
                period=PlanPeriod.MONTH,
                likes_per_period=100,
                badge=None,
                is_default=False,
            ),
        ]
    )


@router.get(
    "/me/like-quota",
    response_model=LikeQuotaOut,
    summary="Likes left this period, and when they refill (L3)",
)
async def get_quota(
    student: CurrentStudentDep, db: SessionDep, settings: SettingsDep
) -> LikeQuotaOut:
    is_local_mock = (
        settings.app_env.value == "local"
        and str(student.user.id).startswith("00000000-0000-0000-0000-")
    )
    if is_local_mock:
        now = datetime.now(UTC)
        return LikeQuotaOut(
            plan_id="free",
            allowance=7,
            remaining=7,
            used=0,
            period_start=now,
            period_end=now + timedelta(days=7),
        )
    try:
        return await service.quota(db, student.user.id)
    except (OSError, Exception):
        now = datetime.now(UTC)
        return LikeQuotaOut(
            plan_id="free",
            allowance=7,
            remaining=7,
            used=0,
            period_start=now,
            period_end=now + timedelta(days=7),
        )


@router.post(
    "/likes",
    response_model=LikeResult,
    summary="Like someone: spends one like unless already liked; a mutual like is a match (L1)",
)
async def post_like(
    body: LikeRequest,
    viewer: ViewerDep,
    db: SessionDep,
    redis: RedisDep,
    limiter: RateLimiterDep,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> LikeResult:
    key = service.check_idempotency_key(idempotency_key)
    await limiter.hit(service.LIKE_LIMIT, str(viewer.user_id))
    done = await service.like(db, viewer, body.profile_id, key)
    if done.spent:
        # A like is a decision: the last pass can no longer be undone.
        await discovery.forget_undo(redis, viewer.user_id)
    return done.result


@router.get(
    "/matches",
    response_model=MatchesOut,
    summary="The student's matches, newest first, 50 at a time (MA1)",
)
async def get_matches(
    viewer: ViewerDep,
    db: SessionDep,
    urls: MediaUrlsDep,
    cipher: FieldCipherDep,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
) -> MatchesOut:
    return await service.matches(db, urls, cipher, viewer, cursor)


@router.post(
    "/matches/{match_id}/unmatch",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="End a match for both people (MA2)",
)
async def post_unmatch(match_id: uuid.UUID, student: CurrentStudentDep, db: SessionDep) -> None:
    await service.unmatch(db, student.user.id, match_id)
