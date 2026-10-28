"""Three tiers: Free, Crush and Crush+, each with its own allowances.

A plan now carries three limits instead of one. NULL means unlimited, which is
why ``likes_per_period`` becomes nullable: Crush+ has no ceiling, and a
sentinel like 9999 would have been a number the UI then had to pretend wasn't
there.

  plan                 swaps   messages   other uses   price
  free                     5          1            1   free
  crush_weekly            15         10           10   ₹49 / week
  crush_plus_monthly  (none)     (none)       (none)   ₹99 / month

``crush_plus_weekly`` (₹29/week) is retired: it undercut the new Crush tier at
₹49/week, so the ladder read backwards. Nobody holds it outside local data; it
stays in the table, inactive, rather than being deleted, so any entitlement
that does reference it still resolves.

Campus and Confessions are free to everyone and are not counted here.

Revision ID: b6d4e2f80a31
Revises: a3f8c2d91e47
Create Date: 2026-10-29 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b6d4e2f80a31"
down_revision: str | None = "a3f8c2d91e47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLANS = sa.table(
    "plans",
    sa.column("id", sa.String),
    sa.column("name", sa.String),
    sa.column("price_paise", sa.Integer),
    sa.column("currency", sa.String),
    sa.column("period", sa.String),
    sa.column("likes_per_period", sa.Integer),
    sa.column("message_allowance", sa.Integer),
    sa.column("feature_use_allowance", sa.Integer),
    sa.column("badge", sa.String),
    sa.column("is_default", sa.Boolean),
    sa.column("is_active", sa.Boolean),
    sa.column("sort_order", sa.SmallInteger),
)


def upgrade() -> None:
    op.add_column("plans", sa.Column("message_allowance", sa.Integer(), nullable=True))
    op.add_column("plans", sa.Column("feature_use_allowance", sa.Integer(), nullable=True))
    op.alter_column("plans", "likes_per_period", existing_type=sa.Integer(), nullable=True)
    op.drop_constraint(op.f("ck_plans_likes_positive"), "plans", type_="check")
    op.create_check_constraint(
        op.f("ck_plans_likes_positive"),
        "plans",
        "likes_per_period IS NULL OR likes_per_period > 0",
    )
    op.create_check_constraint(
        op.f("ck_plans_message_allowance_non_negative"),
        "plans",
        "message_allowance IS NULL OR message_allowance >= 0",
    )
    op.create_check_constraint(
        op.f("ck_plans_feature_use_allowance_non_negative"),
        "plans",
        "feature_use_allowance IS NULL OR feature_use_allowance >= 0",
    )

    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("free"))
        .values(likes_per_period=5, message_allowance=1, feature_use_allowance=1)
    )
    op.bulk_insert(
        PLANS,
        [
            {
                "id": "crush_weekly",
                "name": "Crush",
                "price_paise": 4900,
                "currency": "INR",
                "period": "week",
                "likes_per_period": 15,
                "message_allowance": 10,
                "feature_use_allowance": 10,
                "badge": None,
                "is_default": False,
                "is_active": True,
                "sort_order": 2,
            }
        ],
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_weekly"))
        .values(is_active=False)
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(
            name=op.inline_literal("Crush+"),
            likes_per_period=None,
            message_allowance=None,
            feature_use_allowance=None,
            badge=op.inline_literal("Everything, unlimited"),
            sort_order=3,
        )
    )


def downgrade() -> None:
    op.execute(PLANS.delete().where(PLANS.c.id == op.inline_literal("crush_weekly")))
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_weekly"))
        .values(is_active=True)
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("crush_plus_monthly"))
        .values(
            name=op.inline_literal("Crush+ Monthly"),
            likes_per_period=100,
            badge=None,
            sort_order=3,
        )
    )
    op.execute(
        PLANS.update().where(PLANS.c.id == op.inline_literal("free")).values(likes_per_period=7)
    )
    op.drop_constraint(op.f("ck_plans_feature_use_allowance_non_negative"), "plans", type_="check")
    op.drop_constraint(op.f("ck_plans_message_allowance_non_negative"), "plans", type_="check")
    op.drop_constraint(op.f("ck_plans_likes_positive"), "plans", type_="check")
    op.create_check_constraint(op.f("ck_plans_likes_positive"), "plans", "likes_per_period > 0")
    op.alter_column("plans", "likes_per_period", existing_type=sa.Integer(), nullable=False)
    op.drop_column("plans", "feature_use_allowance")
    op.drop_column("plans", "message_allowance")
