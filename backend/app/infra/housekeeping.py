"""Periodic housekeeping: small jobs that keep shared state honest over time.

Each job runs every ``interval`` seconds with its own database session. Several
processes may run the same jobs at once (API instances, the worker): each job
must be safe to repeat and to race with itself (an ``UPDATE … WHERE`` that moves
each row once, with its outbox events in the same transaction).

It runs where the outbox dispatcher runs (``OUTBOX_WORKER``), because the jobs'
events are delivered from there.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable, Sequence
from contextlib import suppress
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.db.database import Database

log = get_logger(__name__)

TICK_SECONDS = 5.0


@dataclass(frozen=True, slots=True)
class Job:
    name: str
    interval_seconds: float
    # Does the work and commits; returns how many things it changed (for the log).
    run: Callable[[AsyncSession], Awaitable[int]]


class Housekeeper:
    def __init__(self, database: Database, jobs: Sequence[Job]) -> None:
        self.database = database
        self.jobs = list(jobs)
        self._stop = asyncio.Event()

    def stop(self) -> None:
        self._stop.set()

    async def run_once(self, job: Job) -> int:
        async with self.database.session() as db:
            changed = await job.run(db)
        if changed:
            log.info("housekeeping_job", job=job.name, changed=changed)
        return changed

    async def run_all_once(self) -> dict[str, int]:
        """Every job now (tests and one-off runs)."""
        return {job.name: await self.run_once(job) for job in self.jobs}

    async def run(self) -> None:
        log.info("housekeeping_started", jobs=[job.name for job in self.jobs])
        last_run = {job.name: float("-inf") for job in self.jobs}
        while not self._stop.is_set():
            for job in self.jobs:
                if time.monotonic() - last_run[job.name] < job.interval_seconds:
                    continue
                last_run[job.name] = time.monotonic()
                try:
                    await self.run_once(job)
                except OSError as exc:
                    # The exception itself: the log policy writes its type (core.logging).
                    log.warning("housekeeping_waiting_db", job=job.name, error=exc)
                except Exception:
                    log.exception("housekeeping_job_failed", job=job.name)
            with suppress(TimeoutError):
                await asyncio.wait_for(self._stop.wait(), timeout=TICK_SECONDS)
        log.info("housekeeping_stopped")
