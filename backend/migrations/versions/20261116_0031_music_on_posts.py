"""Music a post can be set to.

A catalogue in a table rather than a list in the code, because the point of the
shape is that it is swappable. Today it holds whatever royalty-free clips the
operator has licensed and uploaded (``python -m app.cli music add``); a
provider built for licensing music into user content — Feed.fm, Epidemic
Sound, Songtradr, Lickd — replaces the rows later without touching the app.

What it will never be is Spotify. Their developer policy forbids synchronising
their recordings with video or slideshows, which is exactly what setting a
photo to music is, and their own developer support has told people building
this feature so.

The table starts empty. A catalogue nobody has licensed anything into shows no
music button at all, which is the honest thing for it to do.

``campus_posts`` gains the track and where in it to start. The reference is
``ON DELETE SET NULL`` and retiring a track leaves it referenced on purpose: a
post keeps playing what it was made with until it expires, which is a day away
at most.

Revision ID: e5a74c2d8b13
Revises: d8b36f05a1c9
Create Date: 2026-11-16 16:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e5a74c2d8b13"
down_revision: str | None = "d8b36f05a1c9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "music_tracks",
        sa.Column("id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=80), nullable=False),
        sa.Column("artist", sa.String(length=80), nullable=False),
        sa.Column("object_key", sa.String(length=512), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("licence", sa.String(length=120), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("duration_ms > 0", name=op.f("ck_music_tracks_duration_positive")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_music_tracks")),
    )
    op.create_index(
        "ix_music_tracks_is_active_sort_order", "music_tracks", ["is_active", "sort_order"]
    )
    op.add_column(
        "campus_posts", sa.Column("music_track_id", sa.UUID(as_uuid=True), nullable=True)
    )
    op.add_column(
        "campus_posts",
        sa.Column("music_start_ms", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_foreign_key(
        op.f("fk_campus_posts_music_track_id_music_tracks"),
        "campus_posts",
        "music_tracks",
        ["music_track_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_campus_posts_music_track_id_music_tracks"), "campus_posts", type_="foreignkey"
    )
    op.drop_column("campus_posts", "music_start_ms")
    op.drop_column("campus_posts", "music_track_id")
    op.drop_index("ix_music_tracks_is_active_sort_order", table_name="music_tracks")
    op.drop_table("music_tracks")
