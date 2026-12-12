"""Alembic environment (async engine).

The URL comes from ``sqlalchemy.url`` when set programmatically (tests), or
from the validated application settings (``DATABASE_URL``) otherwise.

Every API container runs these as it starts, so what they log lands in its
log: outside local and test, logging follows the application's policy
(``core.logging``: a failure is its type and frames, never the statement, its
parameters or PostgreSQL's DETAIL line) and the engine hides parameters.
"""

from __future__ import annotations

import asyncio
import time
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import LOG_RELAXED_ENVIRONMENTS, Settings, load_settings
from app.core.logging import configure_logging
from app.db import models  # noqa: F401  (registers every table on Base.metadata)
from app.db.base import PRIVATE_SCHEMA, Base

config = context.config
# A URL set programmatically is the test suite's; otherwise the settings decide.
_settings: Settings | None = None if config.get_main_option("sqlalchemy.url") else load_settings()
RELAXED = _settings is None or _settings.app_env in LOG_RELAXED_ENVIRONMENTS
if _settings is not None and not RELAXED:
    configure_logging(
        level=_settings.log_level,
        fmt=_settings.effective_log_format,
        app_name=f"{_settings.app_name}-migrations",
        environment=_settings.app_env.value,
    )
elif config.config_file_name is not None and not config.attributes.get("skip_logging_config"):
    fileConfig(config.config_file_name)

target_metadata = Base.metadata
# Every API container runs the migrations as it starts. Two starting together
# would both try to apply the same revision; this lock makes the second wait,
# then find there is nothing left to do. The connection holds it, not a
# transaction: a migration that builds an index CONCURRENTLY commits part way,
# and a transaction's lock would go with that commit. Closing the connection
# releases it, however the run ends.
MIGRATION_LOCK = 0x43434D47  # "CCMG"
# The second asks again every second instead of queueing for the lock: a
# statement waiting on a lock holds a snapshot, and CREATE INDEX CONCURRENTLY
# waits for every older snapshot to end, so the first would be waiting for the
# second while the second waits for the first.
LOCK_RETRY_SECONDS = 1.0


def _database_url() -> str:
    url = config.get_main_option("sqlalchemy.url")
    if url:
        return url
    assert _settings is not None
    return _settings.database_url.get_secret_value()


def _include_name(name: str | None, type_: str, _parent_names: object) -> bool:
    if type_ == "schema":
        return name in (None, "public", PRIVATE_SCHEMA)
    return True


def _configure(connection: Connection | None = None, url: str | None = None) -> None:
    context.configure(
        connection=connection,
        url=url,
        target_metadata=target_metadata,
        include_schemas=True,
        include_name=_include_name,
        compare_type=True,
        compare_server_default=True,
        literal_binds=connection is None,
        dialect_opts={"paramstyle": "named"} if connection is None else {},
    )


def run_migrations_offline() -> None:
    _configure(url=_database_url())
    with context.begin_transaction():
        context.run_migrations()


def _take_migration_lock(connection: Connection) -> None:
    """Waits for the migration lock outside any transaction, holding no snapshot."""
    connection.execution_options(isolation_level="AUTOCOMMIT")
    lock = text("SELECT pg_try_advisory_lock(:key)")
    while not connection.scalar(lock, {"key": MIGRATION_LOCK}):
        time.sleep(LOCK_RETRY_SECONDS)
    connection.commit()
    connection.execution_options(isolation_level=connection.default_isolation_level)


def _run_sync(connection: Connection) -> None:
    _take_migration_lock(connection)
    _configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(
        _database_url(), poolclass=pool.NullPool, hide_parameters=not RELAXED
    )
    async with engine.connect() as connection:
        await connection.run_sync(_run_sync)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
