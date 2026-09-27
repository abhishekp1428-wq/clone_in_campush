"""Duo chat (Phase 13).

- ``duo_messages``: encrypted text, ordered by the Duo's ``seq``; unique per
  (Duo, sender, client message id) so a retry can't duplicate a message.
- ``matches.message_seq`` (the last seq given out) and
  ``duo_members.last_read_seq`` (how far each member has read).
- ``message_reactions``: at most one per person per message.
- ``user_settings``: read receipts (the first setting on the server).
- Reports can be about a message.

Revision ID: 3f9c1d7e2b58
Revises: 8d2f5a1c7e93
Create Date: 2026-09-28 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3f9c1d7e2b58"
down_revision: str | None = "8d2f5a1c7e93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REACTIONS = ("heart", "laugh", "sparkles", "thumbs_up")


def _subjects(*values: str) -> None:
    op.drop_constraint(op.f("ck_reports_report_subject"), "reports", type_="check")
    listed = ", ".join(f"'{v}'" for v in values)
    op.create_check_constraint(
        op.f("ck_reports_report_subject"), "reports", f"subject_type IN ({listed})"
    )
    op.drop_constraint(
        op.f("ck_moderation_cases_report_subject"), "moderation_cases", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_moderation_cases_report_subject"), "moderation_cases", f"subject_type IN ({listed})"
    )


def upgrade() -> None:
    op.add_column(
        "matches", sa.Column("message_seq", sa.BigInteger(), server_default="0", nullable=False)
    )
    op.add_column(
        "duo_members",
        sa.Column("last_read_seq", sa.BigInteger(), server_default="0", nullable=False),
    )
    op.create_table(
        "duo_messages",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("sender_id", sa.UUID(), nullable=False),
        sa.Column("client_message_id", sa.String(length=64), nullable=False),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        sa.Column("body", sa.LargeBinary(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("seq >= 1", name=op.f("ck_duo_messages_seq_positive")),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_messages_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sender_id"],
            ["users.id"],
            name=op.f("fk_duo_messages_sender_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duo_messages")),
        sa.UniqueConstraint("match_id", "seq", name=op.f("uq_duo_messages_match_id_seq")),
        sa.UniqueConstraint(
            "match_id",
            "sender_id",
            "client_message_id",
            name=op.f("uq_duo_messages_match_id_sender_id_client_message_id"),
        ),
    )
    op.create_table(
        "message_reactions",
        sa.Column("message_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "reaction",
            sa.Enum(
                *REACTIONS, name="message_reaction_kind", native_enum=False, create_constraint=True
            ),
            nullable=False,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["duo_messages.id"],
            name=op.f("fk_message_reactions_message_id_duo_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_message_reactions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("message_id", "user_id", name=op.f("pk_message_reactions")),
    )
    op.create_table(
        "user_settings",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("read_receipts", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_settings_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_user_settings")),
    )
    _subjects("profile", "duo", "message")


def downgrade() -> None:
    op.execute("DELETE FROM reports WHERE subject_type = 'message'")
    op.execute("DELETE FROM moderation_cases WHERE subject_type = 'message'")
    _subjects("profile", "duo")
    op.drop_table("user_settings")
    op.drop_table("message_reactions")
    op.drop_table("duo_messages")
    op.drop_column("duo_members", "last_read_seq")
    op.drop_column("matches", "message_seq")
