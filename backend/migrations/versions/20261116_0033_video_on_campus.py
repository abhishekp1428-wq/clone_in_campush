"""Video on a Campus post.

A phone records 4K at 60fps, and thirty seconds of that is a couple of hundred
megabytes that every viewer pays for out of our egress bill. So nothing a
phone sends is served: it is probed, re-encoded to a known ceiling (H.264,
1080 on the longest edge, 2.5 Mbit/s, thirty seconds) and the original is
thrown away — the same shape the photo pipeline already has.

The only schema this needs is somewhere to put the length: the variants are
already a JSON map, so ``{"video": …, "poster": …}`` fits beside the photo
sizes without a new column.

Switched off by default (``MEDIA_VIDEO_ENABLED``). It needs ffmpeg on the
machine, and transcoding will take every core it is given — on one small
server those are the API's cores, so it belongs with the media worker in its
own process.

Revision ID: a92d471f6c08
Revises: f1c82a35e9d4
Create Date: 2026-11-16 20:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a92d471f6c08"
down_revision: str | None = "f1c82a35e9d4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("media_assets", sa.Column("duration_ms", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("media_assets", "duration_ms")
