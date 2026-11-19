"""Fixes from the pre-launch QA campaign.

- ``moderation_actions.actor_admin_id``: the console admin who decided. Admins
  are their own table, so they never fit ``actor_user_id`` (A1).
- ``chat_requests``: a declined ask now blocks asking the same person again, in
  the database as well as in the code (REQ-001). Any pair that already slipped
  through keeps its newest live row; older ones become declined, which is what
  they would have been had the rule held.
- ``profiles.arrival_announced_at``: the "someone new on campus" notice goes
  out from the outbox now, after sign-up has committed, rather than inside it
  (A2). This is how its handler knows a retried event was already counted.
  Everyone who finished joining before this was counted at the time.

Revision ID: b7e3c91d4f20
Revises: a92d471f6c08
Create Date: 2026-11-18 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b7e3c91d4f20"
down_revision: str | None = "a92d471f6c08"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "moderation_actions",
        sa.Column("actor_admin_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_moderation_actions_actor_admin_id_admin_users"),
        "moderation_actions",
        "admin_users",
        ["actor_admin_id"],
        ["id"],
        ondelete="SET NULL",
    )

    # One live-or-declined ask per direction. Keep the newest; the rest are
    # what the rule would have made them.
    op.execute(
        """
        UPDATE chat_requests AS older
        SET status = 'declined', decided_at = coalesce(older.decided_at, now())
        FROM chat_requests AS newer
        WHERE older.from_user_id = newer.from_user_id
          AND older.to_user_id = newer.to_user_id
          AND older.status = 'pending'
          AND newer.status IN ('pending', 'declined')
          AND (newer.created_at, newer.id) > (older.created_at, older.id)
        """
    )
    op.execute(
        """
        DELETE FROM chat_requests AS older
        USING chat_requests AS newer
        WHERE older.from_user_id = newer.from_user_id
          AND older.to_user_id = newer.to_user_id
          AND older.status = 'declined'
          AND newer.status IN ('pending', 'declined')
          AND (newer.created_at, newer.id) > (older.created_at, older.id)
        """
    )
    op.drop_index("uq_chat_requests_pending", table_name="chat_requests")
    op.create_index(
        "uq_chat_requests_open_or_declined",
        "chat_requests",
        ["from_user_id", "to_user_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending', 'declined')"),
    )

    op.add_column(
        "profiles",
        sa.Column("arrival_announced_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(
        "UPDATE profiles SET arrival_announced_at = onboarding_completed_at "
        "WHERE onboarding_completed_at IS NOT NULL"
    )


def downgrade() -> None:
    op.drop_column("profiles", "arrival_announced_at")

    op.drop_index("uq_chat_requests_open_or_declined", table_name="chat_requests")
    op.create_index(
        "uq_chat_requests_pending",
        "chat_requests",
        ["from_user_id", "to_user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )

    op.drop_constraint(
        op.f("fk_moderation_actions_actor_admin_id_admin_users"),
        "moderation_actions",
        type_="foreignkey",
    )
    op.drop_column("moderation_actions", "actor_admin_id")
