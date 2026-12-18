"""Add source-qualified iTunes tracks to Duo queues and reactions.

Revision ID: 4f9a2c7d1e60
Revises: b6e2f9a14c73
Create Date: 2026-12-16
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "4f9a2c7d1e60"
down_revision: str | None = "b6e2f9a14c73"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column(
        "duo_queue_items",
        sa.Column(
            "source", sa.String(length=16), server_default=sa.text("'sample'"), nullable=False
        ),
    )
    op.add_column("duo_queue_items", sa.Column("source_track_id", sa.String(length=80)))
    op.execute("UPDATE duo_queue_items SET source_track_id = track_id")
    op.alter_column("duo_queue_items", "source_track_id", nullable=False)
    op.alter_column("duo_queue_items", "source", server_default=None)
    op.add_column("duo_queue_items", sa.Column("artwork_url", sa.String(length=2048)))
    op.add_column("duo_queue_items", sa.Column("link", sa.String(length=2048)))
    op.drop_constraint("uq_duo_queue_items_match_id_track_id", "duo_queue_items", type_="unique")
    op.create_unique_constraint(
        "uq_duo_queue_items_match_id_source_source_track_id",
        "duo_queue_items",
        ["match_id", "source", "source_track_id"],
    )
    op.create_check_constraint(
        "ck_duo_queue_items_source_valid", "duo_queue_items", "source IN ('sample', 'itunes')"
    )

    op.add_column(
        "duo_track_reactions",
        sa.Column(
            "source", sa.String(length=16), server_default=sa.text("'sample'"), nullable=False
        ),
    )
    op.add_column("duo_track_reactions", sa.Column("source_track_id", sa.String(length=80)))
    op.execute("UPDATE duo_track_reactions SET source_track_id = track_id")
    op.alter_column("duo_track_reactions", "source_track_id", nullable=False)
    op.alter_column("duo_track_reactions", "source", server_default=None)
    op.drop_constraint("pk_duo_track_reactions", "duo_track_reactions", type_="primary")
    op.create_primary_key(
        "pk_duo_track_reactions",
        "duo_track_reactions",
        ["match_id", "source", "source_track_id", "user_id"],
    )
    op.create_check_constraint(
        "ck_duo_track_reactions_source_valid",
        "duo_track_reactions",
        "source IN ('sample', 'itunes')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_duo_track_reactions_source_valid", "duo_track_reactions", type_="check")
    op.drop_constraint("pk_duo_track_reactions", "duo_track_reactions", type_="primary")
    op.create_primary_key(
        "pk_duo_track_reactions",
        "duo_track_reactions",
        ["match_id", "track_id", "user_id"],
    )
    op.drop_column("duo_track_reactions", "source_track_id")
    op.drop_column("duo_track_reactions", "source")

    op.drop_constraint("ck_duo_queue_items_source_valid", "duo_queue_items", type_="check")
    op.drop_constraint(
        "uq_duo_queue_items_match_id_source_source_track_id", "duo_queue_items", type_="unique"
    )
    op.create_unique_constraint(
        "uq_duo_queue_items_match_id_track_id", "duo_queue_items", ["match_id", "track_id"]
    )
    op.drop_column("duo_queue_items", "link")
    op.drop_column("duo_queue_items", "artwork_url")
    op.drop_column("duo_queue_items", "source_track_id")
    op.drop_column("duo_queue_items", "source")
