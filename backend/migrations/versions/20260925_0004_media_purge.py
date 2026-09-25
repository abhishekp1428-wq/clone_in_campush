"""Media: record when a deleted asset's objects left the store, and index the
worker's sweep.

Revision ID: 3c7a9e2b5d14
Revises: 8d4e2f1a9c3b
Create Date: 2026-09-25 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3c7a9e2b5d14"
down_revision: str | None = "8d4e2f1a9c3b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("media_assets", sa.Column("purged_at", sa.DateTime(timezone=True)))
    op.create_index(
        op.f("ix_media_assets_status_updated_at"), "media_assets", ["status", "updated_at"]
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_media_assets_status_updated_at"), table_name="media_assets")
    op.drop_column("media_assets", "purged_at")
