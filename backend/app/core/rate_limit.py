"""Fixed-window rate limiting on Redis/Valkey.

Counters live in Redis so every API instance shares them. Identifiers are
passed already hashed (never raw emails or IPs).
"""

from __future__ import annotations

import time
from dataclasses import dataclass

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.errors import too_many_requests
from app.core.logging import get_logger

log = get_logger(__name__)


@dataclass(frozen=True)
class Limit:
    bucket: str
    max_hits: int
    window_seconds: int


class RateLimiter:
    def __init__(self, client: Redis) -> None:
        self.client = client

    @staticmethod
    def _window(limit: Limit, identifier: str) -> tuple[str, int]:
        """This window's key, and the seconds until the next window opens."""
        now = int(time.time())
        window_start = now - (now % limit.window_seconds)
        retry_after = max(1, window_start + limit.window_seconds - now)
        return f"rl:{limit.bucket}:{identifier}:{window_start}", retry_after

    async def _count(self, key: str, limit: Limit) -> int:
        async with self.client.pipeline(transaction=True) as pipe:
            pipe.incr(key)
            pipe.expire(key, limit.window_seconds + 1)
            count, _ = await pipe.execute()
        return int(count)

    async def hit(self, limit: Limit, identifier: str, *, fail_open: bool = False) -> None:
        """Counts one hit; raises 429 (with Retry-After) once the window is full.

        Without Redis the limit fails closed (the error answers 503), which is
        right for anything that writes, sends or spends. ``fail_open`` is for
        limits on reads, which exist to keep one account from monopolising the
        API: a cache outage shouldn't take Discover down with it.
        """
        key, retry_after = self._window(limit, identifier)
        try:
            count = await self._count(key, limit)
        except RedisError:
            if not fail_open:
                raise
            log.warning("rate_limit_unchecked", bucket=limit.bucket)
            return
        if count > limit.max_hits:
            log.warning("rate_limited", bucket=limit.bucket)
            raise too_many_requests(retry_after)

    async def record(self, limit: Limit, identifier: str) -> None:
        """Counts one hit and refuses nothing.

        For limits on failures, where only a refused attempt counts:
        `retry_after_if_full` checks before the attempt, this counts after it.
        """
        key, _ = self._window(limit, identifier)
        await self._count(key, limit)

    async def retry_after_if_full(self, limit: Limit, identifier: str) -> int | None:
        """Seconds until this window ends if it's already full, else None. Counts nothing."""
        key, retry_after = self._window(limit, identifier)
        count = await self.client.get(key)
        if count is not None and int(count) >= limit.max_hits:
            log.warning("rate_limited", bucket=limit.bucket)
            return retry_after
        return None
