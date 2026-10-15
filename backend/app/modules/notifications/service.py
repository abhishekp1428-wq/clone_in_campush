"""In-app notifications service (Phase 18).

Delivers notifications according to student preferences, with deduplication
and collapsing.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.db.enums import NotificationKind
from app.db.models.notifications import Notification
from app.db.models.settings import UserSettings
from app.modules.notifications.schemas import NotificationOut, NotificationsListOut


async def _should_notify(
    db: AsyncSession, user_id: uuid.UUID, kind: NotificationKind
) -> bool:
    """Checks whether the user's notification preferences allow this kind of notification."""
    settings = await db.get(UserSettings, user_id)
    if settings is None:
        return True  # Default is True for all notifications

    match kind:
        case NotificationKind.MATCH:
            return settings.notify_new_matches
        case NotificationKind.LIKE:
            return settings.notify_likes
        case NotificationKind.MESSAGE:
            return settings.notify_messages
        case NotificationKind.INVITATION:
            return settings.notify_invitations
        case NotificationKind.MOMENT:
            return settings.notify_moments


async def deliver_notification(
    db: AsyncSession,
    user_id: uuid.UUID,
    kind: NotificationKind,
    source_id: str,
    title: str,
    body: str,
) -> Notification | None:
    """Delivers or collapses an in-app notification if preferences allow it."""
    if not await _should_notify(db, user_id, kind):
        return None

    # Check for an existing unread notification of the same kind and source
    existing = await db.scalar(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.kind == kind,
            Notification.source_id == source_id,
            Notification.read_at.is_(None),
        )
    )

    if existing is not None:
        # Collapse into the existing notification
        existing.collapsed_count += 1
        existing.title = title
        if kind == NotificationKind.MESSAGE:
            existing.body = f"{existing.collapsed_count} new messages"
        else:
            existing.body = body
        existing.updated_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(existing)
        return existing

    notification = Notification(
        user_id=user_id,
        kind=kind,
        source_id=source_id,
        title=title,
        body=body,
        collapsed_count=1,
    )
    db.add(notification)
    await db.commit()
    await db.refresh(notification)
    return notification


async def list_notifications(
    db: AsyncSession, user_id: uuid.UUID, limit: int = 50
) -> NotificationsListOut:
    """Lists recent notifications for the student, newest first."""
    items_result = await db.scalars(
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
    )
    items = list(items_result.all())

    unread_count = (
        await db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )

    return NotificationsListOut(
        items=[
            NotificationOut(
                id=n.id,
                kind=n.kind,
                source_id=n.source_id,
                title=n.title,
                body=n.body,
                collapsed_count=n.collapsed_count,
                read=n.read_at is not None,
                created_at=n.created_at,
            )
            for n in items
        ],
        unread_count=unread_count,
    )


async def mark_read(
    db: AsyncSession, user_id: uuid.UUID, notification_id: uuid.UUID
) -> None:
    """Marks one notification as read."""
    notification = await db.get(Notification, notification_id)
    if notification is None or notification.user_id != user_id:
        raise not_found("notification_not_found", "Notification not found.")

    if notification.read_at is None:
        notification.read_at = datetime.now(UTC)
        await db.commit()


async def mark_all_read(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Marks all unread notifications for the student as read."""
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    await db.commit()


async def get_unread_count(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Returns the count of unread notifications."""
    return (
        await db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )
