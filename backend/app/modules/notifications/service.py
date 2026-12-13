"""In-app notifications: what is written, and what the student reads.

Each is written by the event it's about (a like, a match, someone new joining,
swaps earned), in that event's own transaction, and only if the student's
settings allow that kind. One row per (student, kind, source): a second event
with the same source collapses into it ("3 people like you this week") and
brings it back to the top as unread, rather than adding another.

Nothing here names who liked the student: that stays behind Likes You.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta, timezone

from sqlalchemy import ColumnElement, and_, delete, func, literal, or_, select, update
from sqlalchemy.dialects.postgresql import Insert, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.db.database import Database, allow_long_statements
from app.db.enums import GenderPreference, NotificationKind, UserStatus
from app.db.models import CollegeMembership, DiscoveryPreference, Profile, User
from app.db.models.notifications import Notification
from app.db.models.settings import UserSettings
from app.infra.outbox import OutboxDispatcher, OutboxMessage
from app.modules.moderation.policy import not_blocked_between
from app.modules.notifications.schemas import NotificationOut, NotificationsListOut

# India keeps one offset all year (no daylight saving), so a fixed one is exact
# and needs no time-zone database, which slim containers and Windows lack.
INDIA = timezone(timedelta(hours=5, minutes=30), "IST")
_UNIQUE = "uq_notifications_user_id_kind_source_id"
#: Emitted by onboarding when a student finishes joining (``announce_arrival``).
MEMBER_JOINED = "campus.member_joined"


async def _should_notify(db: AsyncSession, user_id: uuid.UUID, kind: NotificationKind) -> bool:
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
        case NotificationKind.CAMPUS:
            return settings.notify_new_people
        case NotificationKind.BONUS:
            return True  # swaps they earned: never something to switch off
        case NotificationKind.PROFILE:
            return True  # about their own profile: they need to know


def _collapsing(values: dict[str, object], title_from_count: ColumnElement[str]) -> Insert:
    """An insert that, for a source already notified, counts one more instead."""
    count = Notification.collapsed_count + 1
    return (
        insert(Notification)
        .values(**values)
        .on_conflict_do_update(
            constraint=_UNIQUE,
            set_={
                "collapsed_count": count,
                "title": title_from_count,
                "read_at": None,
                "created_at": func.now(),
                "updated_at": func.now(),
            },
        )
    )


def _week(now: datetime) -> str:
    year, week, _ = now.astimezone(INDIA).isocalendar()
    return f"{year}-W{week:02d}"


async def like_received(db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> None:
    """Someone liked the student: one notification a week, counting them. Unnamed."""
    if not await _should_notify(db, user_id, NotificationKind.LIKE):
        return
    now = now or datetime.now(UTC)
    count = Notification.collapsed_count + 1
    await db.execute(
        _collapsing(
            {
                "user_id": user_id,
                "kind": NotificationKind.LIKE,
                "source_id": _week(now),
                "title": "Someone likes you",
                "body": "They're waiting in Matches.",
            },
            func.concat(count, " people like you this week"),
        )
    )


async def matched(db: AsyncSession, user_id: uuid.UUID, match_id: uuid.UUID, name: str) -> None:
    """The student's like was answered: a match. The other one saw it happen."""
    if not await _should_notify(db, user_id, NotificationKind.MATCH):
        return
    await db.execute(
        insert(Notification)
        .values(
            user_id=user_id,
            kind=NotificationKind.MATCH,
            source_id=str(match_id),
            title="It's a match",
            body=f"You and {name} like each other. Say hi in your Duo.",
        )
        .on_conflict_do_nothing(constraint=_UNIQUE)
    )


async def chat_requested(
    db: AsyncSession, user_id: uuid.UUID, request_id: uuid.UUID, name: str
) -> None:
    """Somebody they played a Campus game with would like to talk.

    Named, unlike a like: they chose this person after doing something with
    them, and an unnamed "somebody wants to talk" is a worse thing to receive
    than a name is. Nothing of what was written is here — that is read when
    they open it, and only if they do.
    """
    if not await _should_notify(db, user_id, NotificationKind.MATCH):
        return
    await db.execute(
        insert(Notification)
        .values(
            user_id=user_id,
            kind=NotificationKind.MATCH,
            source_id=str(request_id),
            title=f"{name} wants to chat",
            body="You played a Campus game together. Open it to read what they said.",
        )
        .on_conflict_do_nothing(constraint=_UNIQUE)
    )


async def bonus(db: AsyncSession, user_id: uuid.UUID, amount: int, why: str, *, ref: str) -> None:
    """Swaps the student earned, once per `ref`."""
    await db.execute(
        insert(Notification)
        .values(
            user_id=user_id,
            kind=NotificationKind.BONUS,
            source_id=ref,
            title=f"+{amount} bonus {'swap' if amount == 1 else 'swaps'}",
            body=f"{why} Bonus swaps never expire.",
        )
        .on_conflict_do_nothing(constraint=_UNIQUE)
    )


async def announce_arrival(db: AsyncSession, newcomer_id: uuid.UUID) -> int:
    """The campus hears that ``newcomer_id`` joined, once. Commits; returns 1 if
    this call announced them.

    Runs from the outbox (``MEMBER_JOINED``), after sign-up has committed, never
    inside it. Inside it, every sign-up wrote a row for everyone already on the
    campus while holding the sign-up's transaction open, and two students
    finishing together locked the same rows in different orders and deadlocked
    (A2). The claim on ``arrival_announced_at`` is what makes a redelivered
    event a no-op, and it commits with the notices or not at all.
    """
    # A notice for everyone on the campus: longer than a request may take.
    await allow_long_statements(db)
    claimed = (
        await db.execute(
            update(Profile)
            .where(
                Profile.user_id == newcomer_id,
                Profile.arrival_announced_at.is_(None),
                Profile.onboarding_completed_at.is_not(None),
            )
            .values(arrival_announced_at=func.now())
            .returning(Profile.college_id, Profile.identity, Profile.onboarding_completed_at)
        )
    ).first()
    if claimed is None:
        await db.commit()
        return 0
    college_id, identity, joined_at = claimed
    active = await db.scalar(
        select(User.id).where(User.id == newcomer_id, User.status == UserStatus.ACTIVE)
    )
    if active is not None:
        await new_on_campus(db, newcomer_id, college_id, identity, joined_at)
    await db.commit()
    return 1


def register(dispatcher: OutboxDispatcher, database: Database) -> None:
    async def member_joined(message: OutboxMessage) -> None:
        async with database.session() as db:
            await announce_arrival(db, uuid.UUID(str(message.payload["userId"])))

    dispatcher.register(MEMBER_JOINED, member_joined)


async def new_on_campus(
    db: AsyncSession,
    newcomer_id: uuid.UUID,
    college_id: uuid.UUID,
    identity: str | None,
    now: datetime | None = None,
) -> None:
    """Someone finished joining: everyone on the campus who might see them in
    Discover hears so, once a day, counted ("3 new people joined today").

    Unnamed, and with nothing about them: branch and year are never shown to
    anyone, and "someone from your branch" would show it. Rows are written in
    one fixed order (by student), so two announcements running at once take
    their row locks in the same order and wait for each other rather than
    deadlocking.
    """
    now = now or datetime.now(UTC)
    day = now.astimezone(INDIA).date().isoformat()
    # Only people whose "Show me" includes the newcomer: the rest would never
    # find them in Discover, so the notification would be a false promise.
    shows_them = or_(
        DiscoveryPreference.gender_pref.is_(None),
        DiscoveryPreference.gender_pref == GenderPreference.EVERYONE,
        and_(
            DiscoveryPreference.gender_pref == GenderPreference.WOMEN, literal(identity == "woman")
        ),
        and_(DiscoveryPreference.gender_pref == GenderPreference.MEN, literal(identity == "man")),
    )
    recipients = (
        select(
            func.gen_random_uuid(),
            CollegeMembership.user_id,
            literal(NotificationKind.CAMPUS.value),
            literal(day),
            literal("Someone new on campus"),
            literal("They might be in Discover now."),
        )
        .select_from(CollegeMembership)
        .join(User, User.id == CollegeMembership.user_id)
        .join(Profile, Profile.user_id == CollegeMembership.user_id)
        .outerjoin(UserSettings, UserSettings.user_id == CollegeMembership.user_id)
        .outerjoin(DiscoveryPreference, DiscoveryPreference.user_id == CollegeMembership.user_id)
        .where(
            CollegeMembership.college_id == college_id,
            CollegeMembership.user_id != newcomer_id,
            User.status == UserStatus.ACTIVE,
            User.deleted_at.is_(None),
            User.human_verified_at.is_not(None),
            User.id_verified_at.is_not(None),
            Profile.onboarding_completed_at.is_not(None),
            func.coalesce(UserSettings.notify_new_people, True),
            shows_them,
            # Someone who blocked them, or whom they blocked, will never see
            # them in Discover either.
            not_blocked_between(newcomer_id, CollegeMembership.user_id),
        )
        .order_by(CollegeMembership.user_id)
    )
    count = Notification.collapsed_count + 1
    await db.execute(
        insert(Notification)
        .from_select(["id", "user_id", "kind", "source_id", "title", "body"], recipients)
        .on_conflict_do_update(
            constraint=_UNIQUE,
            set_={
                "collapsed_count": count,
                "title": func.concat(count, " new people on campus today"),
                "body": "They might be in Discover now.",
                "read_at": None,
                "created_at": func.now(),
                "updated_at": func.now(),
            },
        )
    )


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


async def mark_read(db: AsyncSession, user_id: uuid.UUID, notification_id: uuid.UUID) -> None:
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


#: Read notifications are kept three months, unread ones six: long enough for
#: anyone coming back to the app, short of a record of every like ever had.
KEEP_READ = timedelta(days=90)
KEEP_UNREAD = timedelta(days=180)
PRUNE_CHUNK = 5000


async def prune(db: AsyncSession) -> int:
    """Deletes notifications past their keeping time, a chunk at a time."""
    await allow_long_statements(db)
    now = datetime.now(UTC)
    old = (
        select(Notification.id)
        .where(
            or_(
                and_(Notification.read_at.is_not(None), Notification.created_at < now - KEEP_READ),
                Notification.created_at < now - KEEP_UNREAD,
            )
        )
        .limit(PRUNE_CHUNK)
        .scalar_subquery()
    )
    deleted = await db.execute(
        delete(Notification).where(Notification.id.in_(old)).returning(Notification.id)
    )
    count = len(deleted.all())
    await db.commit()
    return count
