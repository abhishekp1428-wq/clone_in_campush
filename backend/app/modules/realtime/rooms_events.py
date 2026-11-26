"""Room events students hear live (Phase 15), registered with the others in
``publisher.py``. Each is built when it's delivered, for each member:

- ``invitation.changed`` → ``invitation:new`` / ``invitation:updated`` with the
  invitation as that member sees it (``from`` me or them; "sent" or "pending");
- ``queue.added`` → ``queue:added`` with the new items;
- ``track.reaction`` → ``track:reaction`` with both reactions to the track and
  its moment once both reacted;
- ``scene.reaction`` → ``scene:reaction`` likewise for "That scene…";
- ``media.changed`` → ``media:state`` with the music or film state now, and
  the server's time (to place ``effectiveAt`` on each device's clock).

Events for a Duo that has ended since are dropped.
"""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import Database
from app.db.enums import MatchStatus, MediaKind
from app.db.models import DuoInvitation, DuoMediaState, DuoQueueItem, Match
from app.infra.outbox import OutboxDispatcher, OutboxMessage
from app.modules.duos import after_dark
from app.modules.realtime.hub import to_users
from app.modules.realtime.protocol import event
from app.modules.rooms import invitations, media, music
from app.modules.rooms.service import (
    SCENE_REACTION,
    TRACK_REACTION,
    queue_item_out,
    scene_reactions,
    track_reactions,
)

Builder = Callable[[AsyncSession, Match, uuid.UUID], Awaitable[dict[str, Any] | None]]


def _dump(model: Any) -> Any:
    return model.model_dump(mode="json", by_alias=True)


def register(dispatcher: OutboxDispatcher, redis: Redis, database: Database) -> None:
    async def each_member(message: OutboxMessage, build: Builder) -> None:
        """Builds and sends one event per member of an open Duo."""
        async with database.session() as db:
            match = await db.get(Match, uuid.UUID(str(message.payload["duoId"])))
            if match is None or match.status is not MatchStatus.ACTIVE:
                return
            for member in (match.user_low_id, match.user_high_id):
                envelope = await build(db, match, member)
                if envelope is not None:
                    await to_users(redis, [member], envelope)

    async def invitation_changed(message: OutboxMessage) -> None:
        invitation_id = uuid.UUID(str(message.payload["invitationId"]))
        name = "invitation:new" if message.payload.get("change") == "new" else "invitation:updated"

        async def build(db: AsyncSession, match: Match, member: uuid.UUID) -> dict[str, Any] | None:
            found = await db.get(DuoInvitation, invitation_id, populate_existing=True)
            if found is None:
                return None
            if found.activity in await after_dark.hidden_kinds(db, match.id):
                return None  # an After dark game's, while either member has it off
            shown = invitations.view(found, member, datetime.now(UTC))
            return event(name, at=message.created_at, duoId=str(match.id), invitation=_dump(shown))

        await each_member(message, build)

    async def queue_added(message: OutboxMessage) -> None:
        ids = [uuid.UUID(str(item)) for item in message.payload.get("itemIds", [])]

        async def build(db: AsyncSession, match: Match, member: uuid.UUID) -> dict[str, Any] | None:
            items = (
                await db.scalars(
                    select(DuoQueueItem)
                    .where(DuoQueueItem.id.in_(ids))
                    .order_by(DuoQueueItem.position)
                )
            ).all()
            if not items:
                return None
            return event(
                "queue:added",
                at=message.created_at,
                duoId=str(match.id),
                items=[_dump(queue_item_out(item, member)) for item in items],
            )

        await each_member(message, build)

    async def track_reaction(message: OutboxMessage) -> None:
        track_id = str(message.payload["trackId"])

        async def build(db: AsyncSession, match: Match, member: uuid.UUID) -> dict[str, Any] | None:
            shown = await track_reactions(db, match.id, member, track_id)
            return event(
                "track:reaction", at=message.created_at, duoId=str(match.id), **_dump(shown)
            )

        await each_member(message, build)

    async def scene_reaction(message: OutboxMessage) -> None:
        movie_id = str(message.payload["movieId"])

        async def build(db: AsyncSession, match: Match, member: uuid.UUID) -> dict[str, Any] | None:
            shown = await scene_reactions(db, match.id, member, movie_id)
            return event(
                "scene:reaction", at=message.created_at, duoId=str(match.id), **_dump(shown)
            )

        await each_member(message, build)

    async def media_changed(message: OutboxMessage) -> None:
        which = MediaKind(str(message.payload["media"]))

        async def build(db: AsyncSession, match: Match, member: uuid.UUID) -> dict[str, Any] | None:
            state = await db.scalar(
                select(DuoMediaState)
                .where(DuoMediaState.match_id == match.id, DuoMediaState.media == which)
                .execution_options(populate_existing=True)
            )
            if state is None:
                return None
            return event(
                "media:state",
                at=message.created_at,
                duoId=str(match.id),
                state=_dump(media.view(state, member, datetime.now(UTC))),
            )

        await each_member(message, build)

    dispatcher.register(invitations.INVITATION_CHANGED, invitation_changed)
    dispatcher.register(music.QUEUE_ADDED, queue_added)
    dispatcher.register(TRACK_REACTION, track_reaction)
    dispatcher.register(SCENE_REACTION, scene_reaction)
    dispatcher.register(media.MEDIA_CHANGED, media_changed)
