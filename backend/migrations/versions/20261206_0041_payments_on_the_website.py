"""Payments on our own website, failure reasons, and refunds.

* ``payment_orders`` gains the one-time payment page link (a scramble of its
  token, and when it stops working) and the last failed attempt's reason.
* ``payment_orders`` loses the recurring-subscription columns: recurring
  billing was never launched and nothing reads or writes them.
* ``payment_refunds`` records every refund: the owner's, and the ones the
  server makes for payments it can't deliver.

Downgrade drops the new table and columns and restores the old two empty.

Revision ID: 3b9f1c6e2a47
Revises: 7d2e4b8c1a90
Create Date: 2026-12-06 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "3b9f1c6e2a47"
down_revision: str | None = "7d2e4b8c1a90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _enum(name: str, length: int, *values: str) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True, length=length)


def upgrade() -> None:
    op.add_column("payment_orders", sa.Column("handoff_token_hash", sa.String(64), nullable=True))
    op.add_column(
        "payment_orders",
        sa.Column("handoff_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("payment_orders", sa.Column("last_failure_code", sa.String(32), nullable=True))
    op.add_column(
        "payment_orders", sa.Column("last_failure_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_unique_constraint(
        op.f("uq_payment_orders_handoff_token_hash"), "payment_orders", ["handoff_token_hash"]
    )
    op.drop_constraint(
        op.f("uq_payment_orders_razorpay_subscription_id"), "payment_orders", type_="unique"
    )
    op.drop_column("payment_orders", "razorpay_subscription_id")
    op.drop_column("payment_orders", "cancel_at_period_end")

    op.create_table(
        "payment_refunds",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("razorpay_payment_id", sa.String(64), nullable=False),
        sa.Column("razorpay_refund_id", sa.String(64), nullable=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column(
            "reason",
            _enum(
                "refund_reason",
                24,
                "owner",
                "duplicate",
                "plan_conflict",
                "account_deleted",
                "amount_mismatch",
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            _enum("refund_status", 16, "pending", "requested", "processed", "failed"),
            nullable=False,
        ),
        sa.Column("requested_by_admin_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("note", sa.String(200), nullable=True),
        sa.Column("error_code", sa.String(64), nullable=True),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["payment_orders.id"],
            name=op.f("fk_payment_refunds_order_id_payment_orders"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by_admin_id"],
            ["admin_users.id"],
            name=op.f("fk_payment_refunds_requested_by_admin_id_admin_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_payment_refunds")),
        sa.UniqueConstraint(
            "razorpay_payment_id", name=op.f("uq_payment_refunds_razorpay_payment_id")
        ),
        sa.UniqueConstraint("razorpay_refund_id", name=op.f("uq_payment_refunds_razorpay_refund_id")),
    )
    op.create_index(
        op.f("ix_payment_refunds_order_id"), "payment_refunds", ["order_id"], unique=False
    )
    op.create_index(
        "ix_payment_refunds_status_created_at",
        "payment_refunds",
        ["status", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_payment_refunds_status_created_at", table_name="payment_refunds")
    op.drop_index(op.f("ix_payment_refunds_order_id"), table_name="payment_refunds")
    op.drop_table("payment_refunds")
    op.add_column(
        "payment_orders",
        sa.Column(
            "cancel_at_period_end", sa.Boolean(), server_default="false", nullable=False
        ),
    )
    op.add_column(
        "payment_orders", sa.Column("razorpay_subscription_id", sa.String(64), nullable=True)
    )
    op.create_unique_constraint(
        op.f("uq_payment_orders_razorpay_subscription_id"),
        "payment_orders",
        ["razorpay_subscription_id"],
    )
    op.drop_constraint(
        op.f("uq_payment_orders_handoff_token_hash"), "payment_orders", type_="unique"
    )
    op.drop_column("payment_orders", "last_failure_at")
    op.drop_column("payment_orders", "last_failure_code")
    op.drop_column("payment_orders", "handoff_expires_at")
    op.drop_column("payment_orders", "handoff_token_hash")
