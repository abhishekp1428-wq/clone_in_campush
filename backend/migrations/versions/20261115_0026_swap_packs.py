"""Add-on swaps, and one plan at a time.

Running out of swaps mid-week used to leave one option: buy the same plan
again. That is a blunt answer — it charges a week's price for a handful of
swaps — and it sat next to a worse problem. Buying any plan simply replaced
whatever was held, so a student on Crush+ who tapped Crush lost the twenty-odd
days they had already paid for.

So: a plan can no longer be bought while one is active (enforced in the payment
service), and running out is answered by a pack of swaps instead.

- ``swap_packs``: the three packs. Priced above a plan's per-swap rate on
  purpose — ₹19/5, ₹35/10, ₹59/20 against Crush's ₹3.27 a swap — because an
  add-on is the convenient option, never the cheap one.
- ``payment_orders`` can now be for a pack instead of a plan: ``plan_id``
  becomes nullable, ``pack_id`` joins it, and a check constraint keeps exactly
  one of them set, so an order is never for both or neither.
- ``swap_bonus_reason`` gains ``purchased``. The ledger's key is
  (user, reason, ref), and ref is the payment order's id, so a purchase pays
  out exactly once however many times the browser and the webhook both report
  it — the same protection every other bonus already has.

Revision ID: e2f6b81c4d37
Revises: d9a4e17c82b5
Create Date: 2026-11-15 10:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e2f6b81c4d37"
down_revision: str | None = "d9a4e17c82b5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PACKS = sa.table(
    "swap_packs",
    sa.column("id", sa.String),
    sa.column("name", sa.String),
    sa.column("swaps", sa.Integer),
    sa.column("price_paise", sa.Integer),
    sa.column("currency", sa.String),
    sa.column("sort_order", sa.SmallInteger),
)

_REASONS_WITH_PURCHASE = (
    "id_verified",
    "invited_a_friend",
    "joined_by_invite",
    "friend_first_purchase",
    "first_purchase_by_invite",
    "streak",
    "purchased",
)


def _reasons(values: Sequence[str]) -> None:
    listed = ", ".join(f"'{value}'" for value in values)
    op.drop_constraint(op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", type_="check")
    op.create_check_constraint(
        op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", f"reason IN ({listed})"
    )


def upgrade() -> None:
    op.create_table(
        "swap_packs",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=40), nullable=False),
        sa.Column("swaps", sa.Integer(), nullable=False),
        sa.Column("price_paise", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="INR", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("swaps > 0", name=op.f("ck_swap_packs_swaps_positive")),
        sa.CheckConstraint("price_paise > 0", name=op.f("ck_swap_packs_price_positive")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swap_packs")),
    )
    op.bulk_insert(
        PACKS,
        [
            {"id": "swaps_5", "name": "5 swaps", "swaps": 5, "price_paise": 1900,
             "currency": "INR", "sort_order": 10},
            {"id": "swaps_10", "name": "10 swaps", "swaps": 10, "price_paise": 3500,
             "currency": "INR", "sort_order": 20},
            {"id": "swaps_20", "name": "20 swaps", "swaps": 20, "price_paise": 5900,
             "currency": "INR", "sort_order": 30},
        ],
    )

    op.add_column("payment_orders", sa.Column("pack_id", sa.String(length=32), nullable=True))
    op.alter_column("payment_orders", "plan_id", existing_type=sa.String(length=32), nullable=True)
    op.create_foreign_key(
        op.f("fk_payment_orders_pack_id_swap_packs"),
        "payment_orders",
        "swap_packs",
        ["pack_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_payment_orders_plan_or_pack"),
        "payment_orders",
        "(plan_id IS NOT NULL) <> (pack_id IS NOT NULL)",
    )

    _reasons(_REASONS_WITH_PURCHASE)


def downgrade() -> None:
    _reasons(tuple(r for r in _REASONS_WITH_PURCHASE if r != "purchased"))

    # Orders for a pack describe a product that no longer exists, and their
    # swaps were already given; the ledger rows go with the reason above.
    op.execute(sa.text("DELETE FROM swap_bonuses WHERE reason = 'purchased'"))
    op.execute(sa.text("DELETE FROM payment_orders WHERE pack_id IS NOT NULL"))

    op.drop_constraint(op.f("ck_payment_orders_plan_or_pack"), "payment_orders", type_="check")
    op.drop_constraint(
        op.f("fk_payment_orders_pack_id_swap_packs"), "payment_orders", type_="foreignkey"
    )
    op.alter_column("payment_orders", "plan_id", existing_type=sa.String(length=32), nullable=False)
    op.drop_column("payment_orders", "pack_id")
    op.drop_table("swap_packs")
