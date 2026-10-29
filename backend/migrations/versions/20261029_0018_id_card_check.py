"""Proving which student: a photograph of a college ID or library card.

The live check proves a real person is there; this proves which person. An
operator looks at the photograph and decides.

The image carries a name, a roll number and often a date of birth, so it is
kept only until that decision: ``media_asset_id`` is cleared and the asset
deleted on approve or reject, and no student-facing endpoint returns it.

Revision ID: e4f1a9c07b26
Revises: d8b3c05e2f14
Create Date: 2026-10-29 16:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e4f1a9c07b26"
down_revision: str | None = "d8b3c05e2f14"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _enum(name: str, *values: str) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def upgrade() -> None:
    op.drop_constraint(op.f("ck_media_assets_media_purpose"), "media_assets", type_="check")
    op.create_check_constraint(
        op.f("ck_media_assets_media_purpose"),
        "media_assets",
        "purpose IN ('profile_photo', 'campus_post', 'id_card')",
    )

    op.create_table(
        "id_card_checks",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("kind", _enum("id_card_kind", "college_id", "library_card"), nullable=False),
        sa.Column("media_asset_id", sa.UUID(), nullable=True),
        sa.Column(
            "status",
            _enum("id_check_status", "pending", "approved", "rejected"),
            nullable=False,
        ),
        sa.Column("decided_by_admin_id", sa.UUID(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.String(length=200), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_id_card_checks_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["media_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_id_card_checks_media_asset_id_media_assets"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["decided_by_admin_id"],
            ["admin_users.id"],
            name=op.f("fk_id_card_checks_decided_by_admin_id_admin_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_id_card_checks")),
    )
    op.create_index(
        "ix_id_card_checks_status_created_at", "id_card_checks", ["status", "created_at"]
    )
    op.create_index(
        "ix_id_card_checks_user_id_created_at", "id_card_checks", ["user_id", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_id_card_checks_user_id_created_at", table_name="id_card_checks")
    op.drop_index("ix_id_card_checks_status_created_at", table_name="id_card_checks")
    op.drop_table("id_card_checks")
    op.execute("DELETE FROM media_assets WHERE purpose = 'id_card'")
    op.drop_constraint(op.f("ck_media_assets_media_purpose"), "media_assets", type_="check")
    op.create_check_constraint(
        op.f("ck_media_assets_media_purpose"),
        "media_assets",
        "purpose IN ('profile_photo', 'campus_post')",
    )
