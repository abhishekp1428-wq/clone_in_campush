"""Count messages and feature uses in the same period that counts swaps.

A period already existed for swaps; messages and the rooms-and-activities
allowance refill on exactly the same clock, so they are counted on the same row
rather than in tables of their own.

``used`` keeps its CHECK against ``allowance`` (the swap allowance frozen when
the period opened). The two new counters are checked against the plan at spend
time instead: their limits are small and change with the plan, and freezing
them here would mean a student who upgrades mid-week keeps the old ceiling
until the period rolls.

Revision ID: c2a7f1e40b93
Revises: b6d4e2f80a31
Create Date: 2026-10-29 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c2a7f1e40b93"
down_revision: str | None = "b6d4e2f80a31"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "quota_periods",
        sa.Column("messages_used", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "quota_periods",
        sa.Column("feature_uses_used", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_quota_periods_messages_used_non_negative"), "quota_periods", "messages_used >= 0"
    )
    op.create_check_constraint(
        op.f("ck_quota_periods_feature_uses_used_non_negative"),
        "quota_periods",
        "feature_uses_used >= 0",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_quota_periods_feature_uses_used_non_negative"), "quota_periods", type_="check"
    )
    op.drop_constraint(
        op.f("ck_quota_periods_messages_used_non_negative"), "quota_periods", type_="check"
    )
    op.drop_column("quota_periods", "feature_uses_used")
    op.drop_column("quota_periods", "messages_used")
