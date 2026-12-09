"""Profile photos are no longer compared with the live check: the face data goes.

The owner's decision (2026-12-09): what a profile photo shows is the student's
choice, so no photo is refused for not showing them, and the first photo
needn't show a face. The face reference kept from each live check existed only
for that comparison, so the table and every reference in it are deleted, and
the per-photo face answers ("match", "no_face", ...) come out of the moderation
records.

The live check still compares its own photos with each other (the same person
in every one), in memory, while it runs. Nothing about a face is kept after it.

Downgrade puts the empty table back; the deleted references can't be.

Revision ID: 3b9d6f2e8a41
Revises: 0ef1a4668fd3
Create Date: 2026-12-09 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "3b9d6f2e8a41"
down_revision: str | None = "0ef1a4668fd3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_table("face_references")
    op.execute(
        "UPDATE media_assets SET moderation = NULLIF(moderation - 'face', '{}'::jsonb) "
        "WHERE moderation ? 'face'"
    )


def downgrade() -> None:
    op.create_table(
        "face_references",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reference", sa.LargeBinary(), nullable=False),
        sa.Column("model", sa.String(length=40), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_face_references_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_face_references")),
    )
