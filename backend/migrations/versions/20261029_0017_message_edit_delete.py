"""Editing and deleting a message, delivery ticks, and when a message was seen.

Four things, all about one conversation:

- ``duo_messages.edited_at`` — the sender changed the words after sending.
- ``duo_messages.deleted_at`` — the sender took it back for everyone. The row
  stays so the other person sees that something was removed rather than a
  conversation that quietly rewrites itself.
- ``message_hides`` — "delete for me": hidden for one student, untouched for
  the other.
- ``duo_members.delivered_up_to_seq`` and ``last_read_at`` — one tick when the
  server has the message, two when the other device has it, and the time to
  say "Seen 1m ago". ``delivered_up_to_seq`` mirrors ``last_read_seq``: a
  high-water mark that only moves forward.

Revision ID: d8b3c05e2f14
Revises: c2a7f1e40b93
Create Date: 2026-10-29 14:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d8b3c05e2f14"
down_revision: str | None = "c2a7f1e40b93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("duo_messages", sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "duo_messages", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "duo_members",
        sa.Column("delivered_up_to_seq", sa.BigInteger(), server_default="0", nullable=False),
    )
    op.add_column(
        "duo_members", sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_check_constraint(
        op.f("ck_duo_members_delivered_up_to_seq_non_negative"),
        "duo_members",
        "delivered_up_to_seq >= 0",
    )

    op.create_table(
        "message_hides",
        sa.Column("message_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["duo_messages.id"],
            name=op.f("fk_message_hides_message_id_duo_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_message_hides_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("message_id", "user_id", name=op.f("pk_message_hides")),
    )
    op.create_index("ix_message_hides_user_id", "message_hides", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_message_hides_user_id", table_name="message_hides")
    op.drop_table("message_hides")
    op.drop_constraint(
        op.f("ck_duo_members_delivered_up_to_seq_non_negative"), "duo_members", type_="check"
    )
    op.drop_column("duo_members", "last_read_at")
    op.drop_column("duo_members", "delivered_up_to_seq")
    op.drop_column("duo_messages", "deleted_at")
    op.drop_column("duo_messages", "edited_at")
