"""The database provider: one async engine per process, sessions per request."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import LOG_RELAXED_ENVIRONMENTS, Settings

# Server-side limits on every connection the app opens (the migrations' engine has
# none): a runaway statement or a transaction left open can't keep one of the
# pool's few connections, and a request never waits long for a lock. Each ends as
# a 503 the app can retry (``core.errors``).
STATEMENT_TIMEOUT = "15s"
IDLE_IN_TRANSACTION_TIMEOUT = "30s"
LOCK_TIMEOUT = "5s"
# Housekeeping that may run longer sets this for its own transaction.
HOUSEKEEPING_STATEMENT_TIMEOUT = "5min"


async def allow_long_statements(db: AsyncSession) -> None:
    """Lifts the statement limit for the rest of this transaction: for housekeeping
    (erasing an account, pruning, announcing an arrival), never for a request."""
    await db.execute(text(f"SET LOCAL statement_timeout = '{HOUSEKEEPING_STATEMENT_TIMEOUT}'"))


class Database:
    """Owns the connection pool. The engine connects lazily, so the API can start
    (and report "not ready") while the database is unreachable."""

    def __init__(self, settings: Settings) -> None:
        self.engine: AsyncEngine = create_async_engine(
            settings.database_url.get_secret_value(),
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_timeout=settings.database_pool_timeout_seconds,
            pool_pre_ping=True,
            pool_recycle=1800,
            # Config refuses echo outside local and test; this holds even if it didn't.
            echo=settings.database_echo and settings.app_env in LOG_RELAXED_ENVIRONMENTS,
            # A failed statement's error text otherwise carries its parameters,
            # email addresses among them, into the logs (SEC-042). Kept only
            # where someone is debugging on their own machine, or in the suite.
            hide_parameters=settings.app_env not in LOG_RELAXED_ENVIRONMENTS,
            connect_args={
                "timeout": settings.database_connect_timeout_seconds,
                "server_settings": {
                    "application_name": settings.app_name,
                    "statement_timeout": STATEMENT_TIMEOUT,
                    "idle_in_transaction_session_timeout": IDLE_IN_TRANSACTION_TIMEOUT,
                    "lock_timeout": LOCK_TIMEOUT,
                },
            },
        )
        self.sessionmaker: async_sessionmaker[AsyncSession] = async_sessionmaker(
            self.engine, expire_on_commit=False, autoflush=False
        )

    @asynccontextmanager
    async def session(self) -> AsyncIterator[AsyncSession]:
        async with self.sessionmaker() as session:
            yield session

    async def ping(self, limit_seconds: float = 2.0) -> None:
        """Raises if the database can't answer ``SELECT 1`` within ``limit_seconds``."""
        async with asyncio.timeout(limit_seconds), self.engine.connect() as connection:
            await connection.execute(text("SELECT 1"))

    async def dispose(self) -> None:
        await self.engine.dispose()
