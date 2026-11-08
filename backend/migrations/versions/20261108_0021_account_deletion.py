"""Deleting an account: payment records outlive it, and the email waits 30 days.

- ``payment_orders.user_id`` becomes nullable with ``ON DELETE SET NULL``:
  deleting an account keeps its payment records (accounting law requires
  them) with the person removed. They were set to cascade, which would have
  erased the records.
- ``deleted_accounts``: a keyed, one-way scramble of a deleted account's email
  and when, so the same address can't re-join for 30 days (and collect the
  Free swaps and invite bonuses again). Rows older than that are removed.

Revision ID: c3d9b7e15a42
Revises: a8e5c1f40d73
Create Date: 2026-11-08 20:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c3d9b7e15a42"
down_revision: str | None = "a8e5c1f40d73"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        op.f("fk_payment_orders_user_id_users"), "payment_orders", type_="foreignkey"
    )
    op.alter_column("payment_orders", "user_id", existing_type=sa.UUID(), nullable=True)
    op.create_foreign_key(
        op.f("fk_payment_orders_user_id_users"),
        "payment_orders",
        "users",
        ["user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "deleted_accounts",
        sa.Column("email_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "deleted_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.PrimaryKeyConstraint("email_hash", name=op.f("pk_deleted_accounts")),
    )


def downgrade() -> None:
    op.drop_table("deleted_accounts")
    # Records whose account is gone can't point at it again.
    op.execute("DELETE FROM payment_orders WHERE user_id IS NULL")
    op.drop_constraint(
        op.f("fk_payment_orders_user_id_users"), "payment_orders", type_="foreignkey"
    )
    op.alter_column("payment_orders", "user_id", existing_type=sa.UUID(), nullable=False)
    op.create_foreign_key(
        op.f("fk_payment_orders_user_id_users"),
        "payment_orders",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )
