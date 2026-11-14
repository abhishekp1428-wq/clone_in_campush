"""Free gets more to try, Crush stops counting messages, Crush+ paces its swaps.

- Free: 5 swaps to 7. Still once per student, never refilled — five was too few
  to tell whether your campus is actually here.
- Crush: messages become unlimited. Counting a student's messages on a paid plan
  made them ration the thing they paid to do.
- Crush+: 40 swaps a month to 60, handed out 15 a week. A month's worth spendable
  on the first evening leaves four empty weeks and a student who feels cheated by
  a plan that technically gave them everything promised.

``plans.quota_period_days`` is how that last one works: the entitlement still
runs the thirty days that were paid for, but the allowance refills on a shorter
window. NULL, which is every other plan, means the plan's own period.

Revision ID: c7d1a93b6e42
Revises: b4c8e02f7a19
Create Date: 2026-11-15 00:40:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c7d1a93b6e42"
down_revision: str | None = "b4c8e02f7a19"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLANS = sa.table(
    "plans",
    sa.column("id", sa.String),
    sa.column("likes_per_period", sa.Integer),
    sa.column("message_allowance", sa.Integer),
    sa.column("quota_period_days", sa.Integer),
    sa.column("badge", sa.String),
)


def upgrade() -> None:
    op.add_column("plans", sa.Column("quota_period_days", sa.Integer(), nullable=True))
    op.create_check_constraint(
        op.f("ck_plans_quota_period_days_positive"),
        "plans",
        "quota_period_days IS NULL OR quota_period_days > 0",
    )

    op.execute(
        PLANS.update().where(PLANS.c.id == op.inline_literal("free")).values(likes_per_period=7)
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_weekly"))
        .values(message_allowance=None)
    )
    # Crush+ wore "Unlimited chat", which stops telling anyone anything now that
    # Crush has it too. What it alone still gives is every room and game without
    # counting.
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(
            likes_per_period=15,
            quota_period_days=7,
            badge=op.inline_literal("Rooms and games, unlimited"),
        )
    )


def downgrade() -> None:
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(
            likes_per_period=40,
            quota_period_days=None,
            badge=op.inline_literal("Unlimited chat"),
        )
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_weekly"))
        .values(message_allowance=10)
    )
    op.execute(
        PLANS.update().where(PLANS.c.id == op.inline_literal("free")).values(likes_per_period=5)
    )
    op.drop_constraint(op.f("ck_plans_quota_period_days_positive"), "plans", type_="check")
    op.drop_column("plans", "quota_period_days")
