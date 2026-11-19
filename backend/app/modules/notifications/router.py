"""HTTP endpoints for in-app notifications (Phase 18, N1 and N2)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import CurrentUserDep, per_account
from app.modules.notifications import service
from app.modules.notifications.schemas import NotificationsListOut, UnreadCountOut

router = APIRouter(
    prefix="/notifications",
    tags=["notifications"],
    dependencies=[
        Depends(require_trusted_origin),
        # The app polls the unread count; a script polling far faster is not the app.
        per_account(Limit("notifications", 120, 60), fail_open=True),
    ],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "",
    response_model=NotificationsListOut,
    summary="List in-app notifications and unread count (N1)",
)
async def list_notifications(
    current: CurrentUserDep,
    db: SessionDep,
    limit: int = Query(default=50, ge=1, le=100),
) -> NotificationsListOut:
    return await service.list_notifications(db=db, user_id=current.id, limit=limit)


@router.post(
    "/{notification_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark one notification as read (N2)",
)
async def mark_read(
    notification_id: uuid.UUID,
    current: CurrentUserDep,
    db: SessionDep,
) -> None:
    await service.mark_read(db=db, user_id=current.id, notification_id=notification_id)


@router.post(
    "/read-all",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark all unread notifications as read (N2)",
)
async def mark_all_read(
    current: CurrentUserDep,
    db: SessionDep,
) -> None:
    await service.mark_all_read(db=db, user_id=current.id)


@router.get(
    "/unread-count",
    response_model=UnreadCountOut,
    summary="Get count of unread notifications for navigation badge",
)
async def unread_count(
    current: CurrentUserDep,
    db: SessionDep,
) -> UnreadCountOut:
    return UnreadCountOut(unread_count=await service.get_unread_count(db, current.id))
