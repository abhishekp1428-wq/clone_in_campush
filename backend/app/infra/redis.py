"""The Redis/Valkey provider (rate limits and other short-lived counters)."""

from __future__ import annotations

import asyncio

from redis.asyncio import Redis

from app.core.config import Settings


class RedisProvider:
    """Wraps one connection pool. Like the database, it connects lazily."""

    def __init__(self, settings: Settings) -> None:
        self.client: Redis = Redis.from_url(
            settings.redis_url.get_secret_value(),
            socket_connect_timeout=settings.redis_timeout_seconds,
            socket_timeout=settings.redis_timeout_seconds,
            health_check_interval=30,
            decode_responses=False,
        )

    async def ping(self, limit_seconds: float = 2.0) -> None:
        async with asyncio.timeout(limit_seconds):
            await self.client.ping()

    async def close(self) -> None:
        await self.client.aclose()
