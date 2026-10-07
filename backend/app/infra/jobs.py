"""The housekeeping jobs every deployment runs (see ``housekeeping.py``)."""

from __future__ import annotations

from app.db.database import Database
from app.infra.housekeeping import Housekeeper, Job
from app.modules.rooms.invitations import expire_job


def build_housekeeper(database: Database) -> Housekeeper:
    return Housekeeper(
        database,
        [
            # Invitations expire after 24 hours; both members hear about it.
            Job(name="expire_invitations", interval_seconds=60, run=expire_job),
        ],
    )
