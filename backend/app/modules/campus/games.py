"""Quick games between two students who met in the Campus feed.

Tapping Play on a post asks its author to a round of This or That. They have
``INVITE_SECONDS`` to accept; then both play live over the realtime connection.
Nothing about a game is written to the database: it lives in Redis, every key
expires on its own, and once it ends it is gone. No progress, no history.

Keys:

- ``campus:invite:{id}``: the invitation (JSON), for ``INVITE_SECONDS``;
- ``campus:pending:{from}:{to}``: one open invitation per pair and direction;
- ``campus:cooldown:{from}:{to}``: after a decline, a while before asking again;
- ``campus:busy:{user}``: the game a student is in (one at a time);
- ``campus:game:{id}``: the game (JSON, never changed once created);
- ``campus:game:{id}:picks``: ``{round}:{user}`` → the option picked (HSETNX, so a
  pick is final). A round is revealed once both picks are in, and a pick is
  only taken for the round being played;
- ``campus:game:{id}:end``: ``finished`` or ``left:{user}`` (SET NX: the first
  ending wins, and the game lingers ``AFTER_END_SECONDS`` for the results).

Events (each tells the app to re-read, except the invitation itself):
``campus:invite`` to the author, ``campus:invite:declined`` to the inviter,
``campus:invite:cancelled`` to the author, ``campus:game:started`` and
``campus:game:updated`` to both players.
"""

from __future__ import annotations

import json
import random
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal, TypeVar

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, conflict, gone, not_found, service_unavailable, unprocessable
from app.core.ids import uuid7
from app.core.rate_limit import Limit, RateLimiter
from app.db.enums import ActivityKind
from app.db.models import Profile
from app.modules.activities.content import CONTENT
from app.modules.campus.schemas import (
    CampusPersonOut,
    GameInviteOut,
    GameOut,
    GameRoundOut,
    GameStatus,
)
from app.modules.campus.service import (
    Viewer,
    main_photo_urls,
    person_out,
    require_profile,
    visible_post,
)
from app.modules.media.service import MediaUrls
from app.modules.moderation.policy import can_interact
from app.modules.realtime.hub import to_users
from app.modules.realtime.protocol import event

INVITE_SECONDS = 60
DECLINE_COOLDOWN_SECONDS = 600
GAME_SECONDS = 600
AFTER_END_SECONDS = 120
# Its own round count, not the Duo's hand (content.json's ``campusRounds``).
ROUNDS = CONTENT.campus_rounds
# Every card but the tiebreakers, which close a Duo's hand.
QUESTIONS = tuple(
    card.id for card in CONTENT.choice_cards[ActivityKind.THIS_OR_THAT] if not card.tiebreak
)
INVITES_PER_HOUR = Limit("campus_invite", 20, 3_600)

# Deletes a key only while it still holds the given value (releasing a busy
# marker must not release the next game the student started).
_COMPARE_DELETE = """
if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end
return 0
"""

T = TypeVar("T")


def _invite_key(invite_id: uuid.UUID) -> str:
    return f"campus:invite:{invite_id}"


def _pending_key(from_id: uuid.UUID, to_id: uuid.UUID) -> str:
    return f"campus:pending:{from_id}:{to_id}"


def _cooldown_key(from_id: uuid.UUID, to_id: uuid.UUID) -> str:
    return f"campus:cooldown:{from_id}:{to_id}"


def _busy_key(user_id: uuid.UUID) -> str:
    return f"campus:busy:{user_id}"


def _game_key(game_id: uuid.UUID) -> str:
    return f"campus:game:{game_id}"


def _picks_key(game_id: uuid.UUID) -> str:
    return f"campus:game:{game_id}:picks"


def _end_key(game_id: uuid.UUID) -> str:
    return f"campus:game:{game_id}:end"


def _text(value: bytes | str | None) -> str | None:
    if value is None:
        return None
    return value.decode() if isinstance(value, bytes) else value


def invite_gone() -> AppError:
    return gone("invite_expired", "That invite has expired.")


def game_not_found() -> AppError:
    return not_found("game_not_found", "This game has ended.")


async def _guarded(call: Callable[[], Awaitable[T]]) -> T:
    """Games need Redis; without it they are unavailable, not a server error."""
    try:
        return await call()
    except RedisError as exc:
        raise service_unavailable(
            "games_unavailable", "Games aren't available right now. Try again in a moment."
        ) from exc


# --- people -----------------------------------------------------------------------------------


async def _people(
    db: AsyncSession, urls: MediaUrls, user_ids: list[uuid.UUID]
) -> dict[uuid.UUID, CampusPersonOut]:
    profiles = (await db.scalars(select(Profile).where(Profile.user_id.in_(user_ids)))).all()
    faces = await main_photo_urls(db, urls, user_ids)
    return {p.user_id: person_out(p, faces.get(p.user_id)) for p in profiles}


# --- invitations ------------------------------------------------------------------------------


@dataclass(frozen=True)
class Invite:
    id: uuid.UUID
    from_id: uuid.UUID
    to_id: uuid.UUID
    post_id: uuid.UUID

    def dump(self) -> str:
        return json.dumps(
            {
                "id": str(self.id),
                "from": str(self.from_id),
                "to": str(self.to_id),
                "post": str(self.post_id),
            }
        )

    @classmethod
    def load(cls, raw: str) -> Invite:
        data = json.loads(raw)
        return cls(
            id=uuid.UUID(data["id"]),
            from_id=uuid.UUID(data["from"]),
            to_id=uuid.UUID(data["to"]),
            post_id=uuid.UUID(data["post"]),
        )


async def invite(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    limiter: RateLimiter,
    viewer: Viewer,
    post_id: uuid.UUID,
) -> GameInviteOut:
    await require_profile(db, viewer.user_id)
    post = await visible_post(db, viewer.user_id, viewer.college_id, post_id)
    if post.author_id == viewer.user_id:
        raise unprocessable("cannot_play_yourself", "That's your own post.")
    me, them = viewer.user_id, post.author_id

    async def send() -> GameInviteOut:
        if await redis.exists(_busy_key(me)):
            raise conflict("already_playing", "Finish the game you're in first.")
        if await redis.exists(_cooldown_key(me, them)):
            raise conflict("invite_cooldown", "They passed just now. Give it a little while.")
        if await redis.exists(_busy_key(them)):
            raise conflict("partner_busy", "They're in a game right now. Try again in a bit.")
        await limiter.hit(INVITES_PER_HOUR, str(me))
        sent = Invite(id=uuid7(), from_id=me, to_id=them, post_id=post.id)
        if not await redis.set(_pending_key(me, them), str(sent.id), nx=True, ex=INVITE_SECONDS):
            raise conflict("invite_pending", "Your invite is still waiting for an answer.")
        await redis.set(_invite_key(sent.id), sent.dump(), ex=INVITE_SECONDS)
        expires_at = datetime.now(UTC) + timedelta(seconds=INVITE_SECONDS)
        people = await _people(db, urls, [me, them])
        await to_users(
            redis,
            [them],
            event(
                "campus:invite",
                inviteId=str(sent.id),
                postId=str(post.id),
                expiresAt=expires_at.isoformat(),
                inviter=people[me].model_dump(mode="json", by_alias=True),
            ),
        )
        return GameInviteOut(id=sent.id, to=people[them], expires_at=expires_at)

    return await _guarded(send)


async def _take(redis: Redis, invite_id: uuid.UUID, user_id: uuid.UUID, as_: str) -> Invite:
    """Claims an invitation for answering (or withdrawing). Exactly one caller
    gets it: the delete decides, so accepting twice, or accepting while the
    inviter withdraws, cannot both succeed."""
    raw = _text(await redis.get(_invite_key(invite_id)))
    if raw is None:
        raise invite_gone()
    found = Invite.load(raw)
    if (found.to_id if as_ == "to" else found.from_id) != user_id:
        raise invite_gone()
    if not await redis.delete(_invite_key(invite_id)):
        raise invite_gone()
    await redis.eval(_COMPARE_DELETE, 1, _pending_key(found.from_id, found.to_id), str(found.id))
    return found


async def accept(
    db: AsyncSession, redis: Redis, urls: MediaUrls, user_id: uuid.UUID, invite_id: uuid.UUID
) -> GameOut:
    async def start() -> uuid.UUID:
        found = await _take(redis, invite_id, user_id, "to")
        if not await can_interact(db, found.from_id, found.to_id):
            raise invite_gone()
        game_id = uuid7()
        if not await redis.set(_busy_key(found.to_id), str(game_id), nx=True, ex=GAME_SECONDS):
            raise conflict("already_playing", "Finish the game you're in first.")
        if not await redis.set(_busy_key(found.from_id), str(game_id), nx=True, ex=GAME_SECONDS):
            await redis.eval(_COMPARE_DELETE, 1, _busy_key(found.to_id), str(game_id))
            raise conflict("partner_busy", "They just started another game.")
        expires_at = datetime.now(UTC) + timedelta(seconds=GAME_SECONDS)
        game = Game(
            id=game_id,
            players=(found.from_id, found.to_id),
            question_ids=tuple(random.sample(QUESTIONS, ROUNDS)),
            expires_at=expires_at,
        )
        await redis.set(_game_key(game_id), game.dump(), ex=GAME_SECONDS)
        await to_users(
            redis,
            list(game.players),
            event("campus:game:started", gameId=str(game_id), inviteId=str(found.id)),
        )
        return game_id

    game_id = await _guarded(start)
    return await state(db, redis, urls, user_id, game_id)


async def current(redis: Redis, user_id: uuid.UUID) -> uuid.UUID | None:
    """The game the student is still in, if any.

    Closing the app doesn't end a game: without this they would be told to finish
    a game for ten minutes, with no way back to it. It is also how an inviter
    finds a game whose ``campus:game:started`` was lost to a dropped connection.
    """

    async def read() -> uuid.UUID | None:
        game_id = _text(await redis.get(_busy_key(user_id)))
        return uuid.UUID(game_id) if game_id else None

    return await _guarded(read)


async def decline(redis: Redis, user_id: uuid.UUID, invite_id: uuid.UUID) -> None:
    async def run() -> None:
        found = await _take(redis, invite_id, user_id, "to")
        await redis.set(_cooldown_key(found.from_id, found.to_id), "1", ex=DECLINE_COOLDOWN_SECONDS)
        await to_users(
            redis, [found.from_id], event("campus:invite:declined", inviteId=str(found.id))
        )

    await _guarded(run)


async def cancel(redis: Redis, user_id: uuid.UUID, invite_id: uuid.UUID) -> None:
    async def run() -> None:
        found = await _take(redis, invite_id, user_id, "from")
        await to_users(
            redis, [found.to_id], event("campus:invite:cancelled", inviteId=str(found.id))
        )

    await _guarded(run)


# --- the game ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class Game:
    id: uuid.UUID
    players: tuple[uuid.UUID, uuid.UUID]
    question_ids: tuple[str, ...]
    expires_at: datetime

    def dump(self) -> str:
        return json.dumps(
            {
                "id": str(self.id),
                "players": [str(p) for p in self.players],
                "questionIds": list(self.question_ids),
                "expiresAt": self.expires_at.isoformat(),
            }
        )

    @classmethod
    def load(cls, raw: str) -> Game:
        data = json.loads(raw)
        first, second = (uuid.UUID(p) for p in data["players"])
        return cls(
            id=uuid.UUID(data["id"]),
            players=(first, second),
            question_ids=tuple(str(q) for q in data["questionIds"]),
            expires_at=datetime.fromisoformat(data["expiresAt"]),
        )

    def partner_of(self, user_id: uuid.UUID) -> uuid.UUID:
        first, second = self.players
        return second if user_id == first else first


@dataclass(frozen=True)
class Progress:
    """Where a game stands for one player, worked out from the picks."""

    round: int
    results: list[GameRoundOut]
    my_pick: int | None
    they_picked: bool
    status: GameStatus
    left_by: Literal["me", "them"] | None


async def _load(redis: Redis, game_id: uuid.UUID, user_id: uuid.UUID) -> Game:
    raw = _text(await redis.get(_game_key(game_id)))
    if raw is None:
        raise game_not_found()
    game = Game.load(raw)
    if user_id not in game.players:
        raise game_not_found()
    return game


async def _progress(redis: Redis, game: Game, user_id: uuid.UUID) -> Progress:
    other = game.partner_of(user_id)
    stored: dict[Any, Any] = await redis.hgetall(_picks_key(game.id))
    picks = {_text(k): int(_text(v) or 0) for k, v in stored.items()}
    results: list[GameRoundOut] = []
    for index, question_id in enumerate(game.question_ids):
        mine, theirs = picks.get(f"{index}:{user_id}"), picks.get(f"{index}:{other}")
        if mine is None or theirs is None:
            break
        results.append(GameRoundOut(question_id=question_id, mine=mine, theirs=theirs))
    current = len(results)
    end = _text(await redis.get(_end_key(game.id)))
    left_by: Literal["me", "them"] | None = None
    status: GameStatus = "playing"
    if end is not None and end.startswith("left:"):
        status = "left"
        left_by = "me" if end == f"left:{user_id}" else "them"
    elif end == "finished" or current == len(game.question_ids):
        status = "finished"
    return Progress(
        round=current,
        results=results,
        my_pick=picks.get(f"{current}:{user_id}"),
        they_picked=f"{current}:{other}" in picks,
        status=status,
        left_by=left_by,
    )


async def _end(redis: Redis, game: Game, how: str) -> bool:
    """Ends the game once (the first ending wins) and frees both players."""
    if not await redis.set(_end_key(game.id), how, nx=True, ex=AFTER_END_SECONDS):
        return False
    for player in game.players:
        await redis.eval(_COMPARE_DELETE, 1, _busy_key(player), str(game.id))
    await redis.expire(_game_key(game.id), AFTER_END_SECONDS)
    await redis.expire(_picks_key(game.id), AFTER_END_SECONDS)
    return True


async def _changed(redis: Redis, game: Game) -> None:
    await to_users(redis, list(game.players), event("campus:game:updated", gameId=str(game.id)))


async def state(
    db: AsyncSession, redis: Redis, urls: MediaUrls, user_id: uuid.UUID, game_id: uuid.UUID
) -> GameOut:
    game, progress = await _guarded(lambda: _read(redis, game_id, user_id))
    other = game.partner_of(user_id)
    people = await _people(db, urls, [other])
    if other not in people:  # their profile was deleted mid-game
        raise game_not_found()
    return GameOut(
        id=game.id,
        kind="this_or_that",
        partner=people[other],
        question_ids=list(game.question_ids),
        round=progress.round,
        results=progress.results,
        my_pick=progress.my_pick,
        they_picked=progress.they_picked,
        status=progress.status,
        left_by=progress.left_by,
        expires_at=game.expires_at,
    )


async def partner_in(redis: Redis, game_id: uuid.UUID, user_id: uuid.UUID) -> uuid.UUID:
    """Who the student played this game with, read from the live game.

    The pair comes from here rather than from anything the browser sends,
    because this is what makes asking to chat safe: only somebody you actually
    just played with can be asked, and the game is the proof.
    """
    game = await _guarded(lambda: _load(redis, game_id, user_id))
    return game.partner_of(user_id)


async def _read(redis: Redis, game_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Game, Progress]:
    game = await _load(redis, game_id, user_id)
    return game, await _progress(redis, game, user_id)


async def pick(
    db: AsyncSession,
    redis: Redis,
    urls: MediaUrls,
    user_id: uuid.UUID,
    game_id: uuid.UUID,
    round_: int,
    choice: int,
) -> GameOut:
    async def run() -> None:
        game = await _load(redis, game_id, user_id)
        before = await _progress(redis, game, user_id)
        if before.status != "playing":
            raise conflict("game_over", "This game has ended.")
        if round_ < before.round:
            return  # a retry of a pick already revealed: nothing to do
        if round_ > before.round:
            raise conflict("round_not_open", "That round hasn't started yet.")
        if not await can_interact(db, *game.players):
            await _end(redis, game, f"left:{game.partner_of(user_id)}")
            raise game_not_found()
        if not await redis.hsetnx(_picks_key(game.id), f"{round_}:{user_id}", str(choice)):
            return  # already picked this round: a pick is final
        await redis.expireat(_picks_key(game.id), game.expires_at)
        after = await _progress(redis, game, user_id)
        if after.status == "finished":
            await _end(redis, game, "finished")
        await _changed(redis, game)

    await _guarded(run)
    return await state(db, redis, urls, user_id, game_id)


async def leave(redis: Redis, user_id: uuid.UUID, game_id: uuid.UUID) -> None:
    async def run() -> None:
        game = await _load(redis, game_id, user_id)
        progress = await _progress(redis, game, user_id)
        how = "finished" if progress.status == "finished" else f"left:{user_id}"
        if await _end(redis, game, how):
            await _changed(redis, game)

    await _guarded(run)
