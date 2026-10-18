"""Records an operator as the actor of an administrative action.

``audit_logs.actor_user_id`` references ``users``, but admin accounts live in
``admin_users``. Every administrative action recorded the operator in that
column, so each one failed on the foreign key: admin sign-in, moderation
decisions, content removal, suspensions and entitlement grants could not
commit at all.

Operators get their own nullable column, so an action stays attributable and
the queue can be filtered by who worked it.

Revision ID: e1b6c94d270a
Revises: c7a2e5b84f03
Create Date: 2026-10-17 01:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e1b6c94d270a"
down_revision: str | None = "c7a2e5b84f03"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "audit_logs", sa.Column("actor_admin_id", sa.dialects.postgresql.UUID(as_uuid=True))
    )
    op.create_foreign_key(
        op.f("fk_audit_logs_actor_admin_id_admin_users"),
        "audit_logs",
        "admin_users",
        ["actor_admin_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        op.f("ix_audit_logs_actor_admin_id_created_at"),
        "audit_logs",
        ["actor_admin_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_audit_logs_actor_admin_id_created_at"), table_name="audit_logs")
    op.drop_constraint(
        op.f("fk_audit_logs_actor_admin_id_admin_users"), "audit_logs", type_="foreignkey"
    )
    op.drop_column("audit_logs", "actor_admin_id")
