"""Test database helpers: migrations and cleanup against ``campus_crush_test``."""

from __future__ import annotations

import asyncio
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db import models  # noqa: F401  (registers every table)
from app.db.base import Base

BACKEND_ROOT = Path(__file__).resolve().parents[1]

# Reference data written by migrations; never truncated between tests.
REFERENCE_TABLES = {"plans", "swap_packs"}


def alembic_config(database_url: str) -> Config:
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_ROOT / "migrations"))
    config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
    config.attributes["skip_logging_config"] = True
    return config


async def run_alembic(database_url: str, action: str, revision: str = "head") -> None:
    """Runs an Alembic command in a worker thread (env.py starts its own event loop)."""
    config = alembic_config(database_url)
    if action == "upgrade":
        await asyncio.to_thread(command.upgrade, config, revision)
    elif action == "downgrade":
        await asyncio.to_thread(command.downgrade, config, revision)
    elif action == "check":
        await asyncio.to_thread(command.check, config)
    else:
        raise ValueError(action)


def _qualified(table_name: str, schema: str | None) -> str:
    return f'"{schema}"."{table_name}"' if schema else f'"{table_name}"'


async def truncate_all(engine: AsyncEngine) -> None:
    names = [
        _qualified(table.name, table.schema)
        for table in Base.metadata.sorted_tables
        if table.name not in REFERENCE_TABLES
    ]
    async with engine.begin() as connection:
        await connection.execute(text(f"TRUNCATE TABLE {', '.join(names)} CASCADE"))
