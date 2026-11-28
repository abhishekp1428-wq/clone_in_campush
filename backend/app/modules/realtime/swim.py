"""Swim Team's live state, in Valkey (spec, Swim Team; plan W4-12).

Only what lockstep needs, and only for as long as it needs it:

- ``swim:<run>:ready:<user>``: that phone said ``game:ready``; it lapses after
  ``READY_SECONDS``, so both must be ready within that long of each other;
- ``swim:<run>:started``: ``{seed, startAt}``, set once (``SET NX``) when both are
  ready, so two ready messages arriving together still start one swim. It goes
  when either phone leaves (``game:leave``) or the run completes (the publisher,
  on ``activity.changed``), so a finished swim is never handed out or relayed.

Steering is never stored: each ``game:input`` is passed straight to the other phone.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Final, TypedDict

from redis.asyncio import Redis

READY_SECONDS: Final = 30
# Long enough for any swim (at most 30 minutes) and its pauses.
STARTED_SECONDS: Final = 60 * 60
START_DELAY_SECONDS: Final = 3


class Started(TypedDict):
    seed: int
    startAt: str


def _ready_key(run_id: uuid.UUID, user_id: uuid.UUID) -> str:
    return f"swim:{run_id}:ready:{user_id}"


def _started_key(run_id: uuid.UUID) -> str:
    return f"swim:{run_id}:started"


async def mark_ready(redis: Redis, run_id: uuid.UUID, user_id: uuid.UUID) -> None:
    await redis.set(_ready_key(run_id, user_id), "1", ex=READY_SECONDS)


async def all_ready(redis: Redis, run_id: uuid.UUID, members: Sequence[uuid.UUID]) -> bool:
    found = await redis.exists(*(_ready_key(run_id, member) for member in members))
    return int(found) == len(members)


async def start(
    redis: Redis, run_id: uuid.UUID, seed: int, start_at: datetime
) -> tuple[Started, bool]:
    """The swim's start, set now if it wasn't (True), or the one already set (False)."""
    fresh: Started = {"seed": seed, "startAt": start_at.isoformat()}
    created = await redis.set(_started_key(run_id), json.dumps(fresh), nx=True, ex=STARTED_SECONDS)
    if created:
        return fresh, True
    existing = await started(redis, run_id)
    return (existing or fresh), False


async def started(redis: Redis, run_id: uuid.UUID) -> Started | None:
    raw = await redis.get(_started_key(run_id))
    if raw is None:
        return None
    value = json.loads(raw)
    return {"seed": int(value["seed"]), "startAt": str(value["startAt"])}


async def clear(redis: Redis, run_id: uuid.UUID, members: Sequence[uuid.UUID]) -> None:
    await redis.delete(_started_key(run_id), *(_ready_key(run_id, member) for member in members))
