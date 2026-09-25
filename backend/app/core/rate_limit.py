"""Fixed-window rate limiting on Redis/Valkey.

Counters live in Redis so every API instance shares them. Identifiers are
passed already hashed (never raw emails or IPs).
"""

from __future__ import annotations

import time
from dataclasses import dataclass

from redis.asyncio import Redis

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

    async def hit(self, limit: Limit, identifier: str) -> None:
        """Counts one hit; raises 429 (with Retry-After) once the window is full."""
        now = int(time.time())
        window_start = now - (now % limit.window_seconds)
        key = f"rl:{limit.bucket}:{identifier}:{window_start}"
        async with self.client.pipeline(transaction=True) as pipe:
            pipe.incr(key)
            pipe.expire(key, limit.window_seconds + 1)
            count, _ = await pipe.execute()
        if int(count) > limit.max_hits:
            retry_after = max(1, window_start + limit.window_seconds - now)
            log.warning("rate_limited", bucket=limit.bucket)
            raise too_many_requests(retry_after)
