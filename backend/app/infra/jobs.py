"""The housekeeping jobs every deployment runs (see ``housekeeping.py``)."""

from __future__ import annotations

from app.db.database import Database
from app.infra.housekeeping import Housekeeper, Job
from app.modules.campus.service import expire_posts
from app.modules.rooms.invitations import expire_job


def build_housekeeper(database: Database) -> Housekeeper:
    return Housekeeper(
        database,
        [
            # Invitations expire after 24 hours; both members hear about it.
            Job(name="expire_invitations", interval_seconds=60, run=expire_job),
            # Campus posts last a day; their photos go to the media sweep.
            Job(name="expire_campus_posts", interval_seconds=300, run=expire_posts),
        ],
    )
