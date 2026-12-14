"""Cache an optional provider song on Campus posts.

Revision ID: 8b4d2f6a1c90
Revises: 2a7c5e9d1f30
Create Date: 2026-12-14 18:20:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "8b4d2f6a1c90"
down_revision: str | None = "2a7c5e9d1f30"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for name, length in (
        ("music_source", 12),
        ("music_id", 64),
        ("music_title", 160),
        ("music_artist", 160),
        ("music_artwork_url", 2048),
        ("music_preview_url", 2048),
        ("music_link", 2048),
    ):
        op.add_column("campus_posts", sa.Column(name, sa.String(length), nullable=True))
    op.create_check_constraint(
        "campus_post_song_pair_valid",
        "campus_posts",
        "(music_source IS NULL AND music_id IS NULL AND music_title IS NULL AND music_artist IS NULL) "
        "OR (music_source IN ('itunes', 'youtube') AND music_id IS NOT NULL "
        "AND music_title IS NOT NULL AND music_artist IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("campus_post_song_pair_valid", "campus_posts", type_="check")
    for name in (
        "music_link",
        "music_preview_url",
        "music_artwork_url",
        "music_artist",
        "music_title",
        "music_id",
        "music_source",
    ):
        op.drop_column("campus_posts", name)
