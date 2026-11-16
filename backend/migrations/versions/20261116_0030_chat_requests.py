"""Asking to talk to somebody you played a Campus game with.

Discover is how students reach each other and a match is what opens a
conversation. A Campus game is the one other place two people who have not
matched actually do something together, and wanting to carry that on is a real
thing to want.

What it must not become is a way to buy your way into somebody's inbox. The
message is written and paid for by the sender — it spends their message
allowance, like any other message — and then waits. It is delivered only if the
person it is addressed to says yes, and saying nothing is a complete answer.
Declining is silent: "they said no" is not something the sender is owed.

Accepting creates the pair's match, so the Duo, the conversation and the rooms
are the same machinery a mutual like opens. There is no second kind of
conversation to keep working.

One pending request per direction, enforced by a partial unique index: asking
again while the first is waiting is pestering, not asking. A declined row is
kept for the same reason, and is never shown to the sender.

Revision ID: d8b36f05a1c9
Revises: c4e81b7a90d2
Create Date: 2026-11-16 14:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d8b36f05a1c9"
down_revision: str | None = "c4e81b7a90d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STATUSES = ("pending", "accepted", "declined")


def upgrade() -> None:
    op.create_table(
        "chat_requests",
        sa.Column("id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("from_user_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("to_user_id", sa.UUID(as_uuid=True), nullable=False),
        sa.Column("body", sa.LargeBinary(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                *_STATUSES,
                name="chat_request_status",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("game_id", sa.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("from_user_id <> to_user_id", name=op.f("ck_chat_requests_not_to_self")),
        sa.ForeignKeyConstraint(
            ["from_user_id"],
            ["users.id"],
            name=op.f("fk_chat_requests_from_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["to_user_id"],
            ["users.id"],
            name=op.f("fk_chat_requests_to_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_requests")),
    )
    op.create_index(
        "uq_chat_requests_pending",
        "chat_requests",
        ["from_user_id", "to_user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "ix_chat_requests_to_user_id_status", "chat_requests", ["to_user_id", "status"]
    )


def downgrade() -> None:
    op.drop_index("ix_chat_requests_to_user_id_status", table_name="chat_requests")
    op.drop_index(
        "uq_chat_requests_pending",
        table_name="chat_requests",
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.drop_table("chat_requests")
