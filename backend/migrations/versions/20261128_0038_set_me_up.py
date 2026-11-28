"""Set me up: one pick per student per plan period.

``plans`` gains how many picks a period holds (``pick_allowance``, 1 on every
plan) and the period itself (``pick_period``): a calendar week on Free and
Crush, a day on Crush+. ``set_me_up_picks`` keeps every pick the server made,
so asking again returns the same person and nobody is picked twice for the
same student. Downgrade drops the table and the two columns.

Revision ID: 9adff11a9dc6
Revises: 3b9e6d2c7a41
Create Date: 2026-11-28 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "9adff11a9dc6"
down_revision: str | None = "3b9e6d2c7a41"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "plans", sa.Column("pick_allowance", sa.Integer(), server_default="1", nullable=False)
    )
    op.add_column(
        "plans",
        sa.Column("pick_period", sa.String(length=8), server_default="week", nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_plans_pick_allowance_non_negative"), "plans", "pick_allowance >= 0"
    )
    op.create_check_constraint(
        op.f("ck_plans_pick_period_valid"), "plans", "pick_period IN ('week', 'day')"
    )
    op.execute("UPDATE plans SET pick_period = 'day' WHERE id = 'crush_plus_monthly'")

    op.create_table(
        "set_me_up_picks",
        sa.Column("id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("picked_user_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("counts", postgresql.ARRAY(sa.Integer()), nullable=False),
        sa.Column("liked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("void_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("user_id <> picked_user_id", name=op.f("ck_set_me_up_picks_not_self")),
        sa.CheckConstraint(
            "cardinality(counts) = 3", name=op.f("ck_set_me_up_picks_three_counts")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_set_me_up_picks_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["picked_user_id"],
            ["users.id"],
            name=op.f("fk_set_me_up_picks_picked_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_set_me_up_picks")),
        sa.UniqueConstraint(
            "user_id", "picked_user_id", name=op.f("uq_set_me_up_picks_user_id_picked_user_id")
        ),
    )
    op.create_index(
        "ix_set_me_up_picks_user_id_created_at",
        "set_me_up_picks",
        ["user_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        op.f("ix_set_me_up_picks_picked_user_id"),
        "set_me_up_picks",
        ["picked_user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_set_me_up_picks_picked_user_id"), table_name="set_me_up_picks")
    op.drop_index("ix_set_me_up_picks_user_id_created_at", table_name="set_me_up_picks")
    op.drop_table("set_me_up_picks")
    op.drop_constraint(op.f("ck_plans_pick_period_valid"), "plans", type_="check")
    op.drop_constraint(op.f("ck_plans_pick_allowance_non_negative"), "plans", type_="check")
    op.drop_column("plans", "pick_period")
    op.drop_column("plans", "pick_allowance")
