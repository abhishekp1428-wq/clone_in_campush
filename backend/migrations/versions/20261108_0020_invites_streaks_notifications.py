"""Invites, the 3-day streak, the Discover boosts and the notifications that bring people back.

- ``users``: ``invite_code`` (made on first use), ``invited_by_id`` and
  ``invited_at`` (the code a new student entered), ``last_active_at`` (when the
  app last checked in: Discover puts recently active students first), and the
  streak (``streak_days`` ending on ``streak_day``, an India date).
- ``swap_bonuses`` is keyed on ``ref`` instead of ``source_user_id``: a streak
  pays out more than once (one per streak, by its date), so "once per reason
  and person" became "once per reason and ref". The person stays in
  ``source_user_id``. New reasons: a friend's first purchase (both sides of
  it), and the streak.
- ``notifications``: one row per (student, kind, source), so a source collapses
  into one notification ("3 people like you this week") instead of piling up.
  New kinds: ``campus`` (new people on your campus) and ``bonus`` (swaps you
  earned). ``user_settings.notify_new_people`` lets a student turn the first off.

Revision ID: a8e5c1f40d73
Revises: f2c7d3a91b58
Create Date: 2026-11-08 16:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a8e5c1f40d73"
down_revision: str | None = "f2c7d3a91b58"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_REASONS_BEFORE = ("id_verified", "invited_a_friend", "joined_by_invite")
_REASONS_AFTER = (*_REASONS_BEFORE, "friend_first_purchase", "first_purchase_by_invite", "streak")
_KINDS_BEFORE = ("match", "like", "message", "invitation", "moment")
_KINDS_AFTER = (*_KINDS_BEFORE, "campus", "bonus")


def _in(column: str, values: Sequence[str]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def upgrade() -> None:
    op.add_column("users", sa.Column("invite_code", sa.String(length=12), nullable=True))
    op.create_unique_constraint(op.f("uq_users_invite_code"), "users", ["invite_code"])
    op.add_column("users", sa.Column("invited_by_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_users_invited_by_id_users"),
        "users",
        "users",
        ["invited_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_users_invited_by_id", "users", ["invited_by_id"])
    op.add_column("users", sa.Column("invited_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("last_active_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "users",
        sa.Column("streak_days", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column("users", sa.Column("streak_day", sa.Date(), nullable=True))

    op.add_column(
        "swap_bonuses",
        sa.Column("ref", sa.String(length=40), server_default=sa.text("''"), nullable=False),
    )
    op.execute("UPDATE swap_bonuses SET ref = coalesce(source_user_id::text, '')")
    op.drop_constraint(
        op.f("uq_swap_bonuses_user_id_reason_source_user_id"), "swap_bonuses", type_="unique"
    )
    op.create_unique_constraint(
        op.f("uq_swap_bonuses_user_id_reason_ref"), "swap_bonuses", ["user_id", "reason", "ref"]
    )
    op.drop_constraint(op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", type_="check")
    # A non-native enum is a VARCHAR as wide as its longest value when created.
    op.alter_column(
        "swap_bonuses",
        "reason",
        existing_type=sa.String(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    op.create_check_constraint(
        op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", _in("reason", _REASONS_AFTER)
    )

    op.drop_index("ix_notifications_user_id_kind_source", table_name="notifications")
    op.create_unique_constraint(
        op.f("uq_notifications_user_id_kind_source_id"),
        "notifications",
        ["user_id", "kind", "source_id"],
    )
    op.drop_constraint(op.f("ck_notifications_notification_kind"), "notifications", type_="check")
    op.create_check_constraint(
        op.f("ck_notifications_notification_kind"), "notifications", _in("kind", _KINDS_AFTER)
    )

    op.add_column(
        "user_settings",
        sa.Column(
            "notify_new_people", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
    )
    # The purchase confirmation email, sent once per payment.
    op.add_column(
        "payment_orders", sa.Column("receipt_sent_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("payment_orders", "receipt_sent_at")
    op.drop_column("user_settings", "notify_new_people")

    op.execute("DELETE FROM notifications WHERE kind IN ('campus', 'bonus')")
    op.drop_constraint(op.f("ck_notifications_notification_kind"), "notifications", type_="check")
    op.create_check_constraint(
        op.f("ck_notifications_notification_kind"), "notifications", _in("kind", _KINDS_BEFORE)
    )
    op.drop_constraint(
        op.f("uq_notifications_user_id_kind_source_id"), "notifications", type_="unique"
    )
    op.create_index(
        "ix_notifications_user_id_kind_source", "notifications", ["user_id", "kind", "source_id"]
    )

    op.execute(
        "DELETE FROM swap_bonuses WHERE reason IN "
        "('friend_first_purchase', 'first_purchase_by_invite', 'streak')"
    )
    op.drop_constraint(op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", type_="check")
    op.alter_column(
        "swap_bonuses",
        "reason",
        existing_type=sa.String(length=24),
        type_=sa.String(length=16),
        existing_nullable=False,
    )
    op.create_check_constraint(
        op.f("ck_swap_bonuses_swap_bonus_reason"), "swap_bonuses", _in("reason", _REASONS_BEFORE)
    )
    op.drop_constraint(op.f("uq_swap_bonuses_user_id_reason_ref"), "swap_bonuses", type_="unique")
    op.create_unique_constraint(
        op.f("uq_swap_bonuses_user_id_reason_source_user_id"),
        "swap_bonuses",
        ["user_id", "reason", "source_user_id"],
        postgresql_nulls_not_distinct=True,
    )
    op.drop_column("swap_bonuses", "ref")

    op.drop_column("users", "streak_day")
    op.drop_column("users", "streak_days")
    op.drop_column("users", "last_active_at")
    op.drop_column("users", "invited_at")
    op.drop_index("ix_users_invited_by_id", table_name="users")
    op.drop_constraint(op.f("fk_users_invited_by_id_users"), "users", type_="foreignkey")
    op.drop_column("users", "invited_by_id")
    op.drop_constraint(op.f("uq_users_invite_code"), "users", type_="unique")
    op.drop_column("users", "invite_code")
