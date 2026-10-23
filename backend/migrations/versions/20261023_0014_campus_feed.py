"""The Campus feed: day-long photo posts, their likes, and reporting a post.

- campus_posts, campus_post_likes.
- media purpose 'campus_post', so a post's photo is told apart from a profile photo.
- report subject 'post'.

Revision ID: a3f8c2d91e47
Revises: e1b6c94d270a
Create Date: 2026-10-23 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a3f8c2d91e47"
down_revision: str | None = "e1b6c94d270a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _check(table: str, name: str, column: str, values: Sequence[str]) -> None:
    op.drop_constraint(op.f(name), table, type_="check")
    listed = ", ".join(f"'{v}'" for v in values)
    op.create_check_constraint(op.f(name), table, f"{column} IN ({listed})")


def _subjects(*values: str) -> None:
    _check("reports", "ck_reports_report_subject", "subject_type", values)
    _check("moderation_cases", "ck_moderation_cases_report_subject", "subject_type", values)


def upgrade() -> None:
    _subjects("profile", "duo", "message", "confession", "post")
    _check(
        "media_assets", "ck_media_assets_media_purpose", "purpose", ("profile_photo", "campus_post")
    )

    op.create_table(
        "campus_posts",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("college_id", sa.UUID(), nullable=False),
        sa.Column("author_id", sa.UUID(), nullable=False),
        sa.Column("media_asset_id", sa.UUID(), nullable=False),
        sa.Column("caption", sa.String(length=220), nullable=False),
        sa.Column("report_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "report_count >= 0", name=op.f("ck_campus_posts_report_count_non_negative")
        ),
        sa.CheckConstraint(
            "length(caption) <= 220", name=op.f("ck_campus_posts_caption_length_valid")
        ),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["users.id"],
            name=op.f("fk_campus_posts_author_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["college_id"],
            ["colleges.id"],
            name=op.f("fk_campus_posts_college_id_colleges"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["media_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_campus_posts_media_asset_id_media_assets"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campus_posts")),
        sa.UniqueConstraint("media_asset_id", name=op.f("uq_campus_posts_media_asset_id")),
    )
    op.create_index(
        "ix_campus_posts_college_id_created_at", "campus_posts", ["college_id", "created_at"]
    )
    op.create_index(
        "ix_campus_posts_author_id_created_at", "campus_posts", ["author_id", "created_at"]
    )
    op.create_index("ix_campus_posts_expires_at", "campus_posts", ["expires_at"])

    op.create_table(
        "campus_post_likes",
        sa.Column("post_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["post_id"],
            ["campus_posts.id"],
            name=op.f("fk_campus_post_likes_post_id_campus_posts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_campus_post_likes_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("post_id", "user_id", name=op.f("pk_campus_post_likes")),
    )
    op.create_index("ix_campus_post_likes_user_id", "campus_post_likes", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_campus_post_likes_user_id", table_name="campus_post_likes")
    op.drop_table("campus_post_likes")
    op.drop_index("ix_campus_posts_expires_at", table_name="campus_posts")
    op.drop_index("ix_campus_posts_author_id_created_at", table_name="campus_posts")
    op.drop_index("ix_campus_posts_college_id_created_at", table_name="campus_posts")
    op.drop_table("campus_posts")
    # Reports of posts, and post photos, have nowhere to go once the tables are gone.
    op.execute("DELETE FROM moderation_cases WHERE subject_type = 'post'")
    op.execute("DELETE FROM reports WHERE subject_type = 'post'")
    op.execute("DELETE FROM media_assets WHERE purpose = 'campus_post'")
    _check("media_assets", "ck_media_assets_media_purpose", "purpose", ("profile_photo",))
    _subjects("profile", "duo", "message", "confession")
