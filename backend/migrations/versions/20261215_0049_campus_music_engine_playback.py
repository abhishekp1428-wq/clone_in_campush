"""Use fresh engine previews instead of storing preview URLs.

Revision ID: b6e2f9a14c73
Revises: 8b4d2f6a1c90
Create Date: 2026-12-15 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b6e2f9a14c73"
down_revision: str | None = "8b4d2f6a1c90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("campus_post_song_pair_valid", "campus_posts", type_="check")
    op.drop_column("campus_posts", "music_preview_url")
    op.add_column("campus_posts", sa.Column("music_start_sec", sa.Integer(), nullable=True))
    op.execute("UPDATE campus_posts SET music_start_sec = 0 WHERE music_source IS NOT NULL")
    op.create_check_constraint(
        "campus_post_song_pair_valid",
        "campus_posts",
        "(music_source IS NULL AND music_id IS NULL AND music_title IS NULL AND music_artist IS NULL "
        "AND music_start_sec IS NULL) OR (music_source IN ('itunes', 'youtube') "
        "AND music_id IS NOT NULL AND music_title IS NOT NULL AND music_artist IS NOT NULL "
        "AND music_start_sec >= 0)",
    )


def downgrade() -> None:
    op.drop_constraint("campus_post_song_pair_valid", "campus_posts", type_="check")
    op.drop_column("campus_posts", "music_start_sec")
    op.add_column("campus_posts", sa.Column("music_preview_url", sa.String(length=2048)))
    op.create_check_constraint(
        "campus_post_song_pair_valid",
        "campus_posts",
        "(music_source IS NULL AND music_id IS NULL AND music_title IS NULL AND music_artist IS NULL) "
        "OR (music_source IN ('itunes', 'youtube') AND music_id IS NOT NULL "
        "AND music_title IS NOT NULL AND music_artist IS NOT NULL)",
    )
