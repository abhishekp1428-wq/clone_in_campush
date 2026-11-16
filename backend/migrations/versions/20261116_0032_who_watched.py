"""Who watched a story.

The author asking "who saw this?" is the strongest pull a story has, and until
now nothing recorded it: watching was kept in the browser, only so a circle
could be dimmed. A count the server does not hold is a count the app would
have to invent.

The rule it follows is the one the like count already follows: only the author
sees anything. A viewer is never told they were counted and never sees anybody
else's views. Names are a paid tier — Free sees how many, a plan sees who —
which is the oldest trade in this kind of product and an honest one, because
the number alone is still a true answer.

Rows go with the post, a day after it was shared.

Revision ID: f1c82a35e9d4
Revises: e5a74c2d8b13
Create Date: 2026-11-16 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f1c82a35e9d4"
down_revision: str | None = "e5a74c2d8b13"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "campus_post_views",
        sa.Column("post_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["post_id"],
            ["campus_posts.id"],
            name=op.f("fk_campus_post_views_post_id_campus_posts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_campus_post_views_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("post_id", "user_id", name=op.f("pk_campus_post_views")),
    )
    op.create_index(
        op.f("ix_campus_post_views_user_id"), "campus_post_views", ["user_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_campus_post_views_user_id"), table_name="campus_post_views")
    op.drop_table("campus_post_views")
