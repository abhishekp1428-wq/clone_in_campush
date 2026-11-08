"""Free's swaps are once per student; Crush+ has 40; extra swaps can be earned.

- ``plans.likes_refill``: false on Free. Its 5 swaps are a one-off allowance per
  student: they don't refill each week, and leaving for a paid plan and coming
  back doesn't hand out another 5. Paid plans refill with every period, and
  every plan's messages and rooms still refill as before.
- Crush+ (₹99, 30 days) gives 40 swaps instead of unlimited. Its chat and rooms
  stay unlimited, so the badge says that.
- ``users.bonus_swaps`` and the ``swap_bonuses`` ledger: extra swaps earned by
  an approved ID check or an invite, spent after the plan's own run out and
  never expiring. The ledger's unique key (NULLS NOT DISTINCT, Postgres 15+)
  pays each reason out once per student, and an invite once per friend.

Revision ID: f2c7d3a91b58
Revises: e4f1a9c07b26
Create Date: 2026-11-08 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2c7d3a91b58"
down_revision: str | None = "e4f1a9c07b26"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLANS = sa.table(
    "plans",
    sa.column("id", sa.String),
    sa.column("likes_per_period", sa.Integer),
    sa.column("likes_refill", sa.Boolean),
    sa.column("badge", sa.String),
)


def upgrade() -> None:
    op.add_column(
        "plans",
        sa.Column("likes_refill", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.execute(
        PLANS.update().where(PLANS.c.id == op.inline_literal("free")).values(likes_refill=False)
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(likes_per_period=40, badge=op.inline_literal("Unlimited chat"))
    )

    op.add_column(
        "users",
        sa.Column("bonus_swaps", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_users_bonus_swaps_non_negative"), "users", "bonus_swaps >= 0"
    )

    op.create_table(
        "swap_bonuses",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "reason",
            sa.Enum(
                "id_verified",
                "invited_a_friend",
                "joined_by_invite",
                name="swap_bonus_reason",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("source_user_id", sa.UUID(), nullable=True),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_swap_bonuses_amount_positive")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_swap_bonuses_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["source_user_id"],
            ["users.id"],
            name=op.f("fk_swap_bonuses_source_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swap_bonuses")),
        sa.UniqueConstraint(
            "user_id",
            "reason",
            "source_user_id",
            name=op.f("uq_swap_bonuses_user_id_reason_source_user_id"),
            postgresql_nulls_not_distinct=True,
        ),
    )


def downgrade() -> None:
    op.drop_table("swap_bonuses")
    op.drop_constraint(op.f("ck_users_bonus_swaps_non_negative"), "users", type_="check")
    op.drop_column("users", "bonus_swaps")
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(likes_per_period=None, badge=op.inline_literal("Everything, unlimited"))
    )
    op.drop_column("plans", "likes_refill")
