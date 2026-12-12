"""Indexes for a full campus, and autovacuum for the busiest tables.

Measured on a test campus of 20,000 students (10 million messages, 2 million
game runs):

- ``ix_duo_moments_run_id``: opening a Duo read every moment on campus to find
  its runs' moments.
- ``ix_activity_runs_completed_at``: the weekly board reads a week of finished runs.
- One index per foreign key to ``users`` (or to a row an account's deletion
  removes) that had none. Erasing an account deletes or clears the rows that point
  at it, and without an index each of those is a scan of the whole table, once
  per deleted row: 52 seconds for a typical student, in one locked transaction.
  ``swap_bonuses.source_user_id`` is also read when a refund takes a bonus back.
- ``ix_notifications_user_id`` goes: two other indexes begin with ``user_id``.
- Autovacuum and fillfactor for the tables written most (outbox, notifications,
  every message updates its Duo's ``matches`` row and ``duo_members`` rows).

The indexes are built ``CONCURRENTLY``, so nothing waits while they build: outside
a transaction, which commits whatever ran before. A build that was interrupted
leaves an invalid index behind; running this again drops it and builds it anew,
and skips the ones already built. ``env.py`` holds the migration lock on the
connection rather than the transaction for this reason.

Downgrade puts ``ix_notifications_user_id`` back and removes the rest.

Revision ID: 6d2f8b0c4e17
Revises: 9c4e1a7b3d52
Create Date: 2026-12-12 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "6d2f8b0c4e17"
down_revision: str | None = "9c4e1a7b3d52"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (name, table, column, partial index condition)
_INDEXES: tuple[tuple[str, str, str, str | None], ...] = (
    ("ix_duo_moments_run_id", "duo_moments", "run_id", "run_id IS NOT NULL"),
    ("ix_activity_runs_completed_at", "activity_runs", "completed_at", "status = 'completed'"),
    ("ix_duo_messages_sender_id", "duo_messages", "sender_id", None),
    ("ix_activity_answers_user_id", "activity_answers", "user_id", None),
    ("ix_activity_runs_started_by_id", "activity_runs", "started_by_id", None),
    ("ix_passes_to_user_id", "passes", "to_user_id", None),
    ("ix_message_reactions_user_id", "message_reactions", "user_id", None),
    ("ix_chat_requests_from_user_id", "chat_requests", "from_user_id", None),
    ("ix_matches_ended_by_id", "matches", "ended_by_id", "ended_by_id IS NOT NULL"),
    ("ix_duo_names_named_by_id", "duo_names", "named_by_id", None),
    ("ix_duo_invitations_from_user_id", "duo_invitations", "from_user_id", None),
    ("ix_duo_queue_items_added_by_id", "duo_queue_items", "added_by_id", "added_by_id IS NOT NULL"),
    ("ix_duo_track_reactions_user_id", "duo_track_reactions", "user_id", None),
    ("ix_duo_scene_reactions_user_id", "duo_scene_reactions", "user_id", None),
    (
        "ix_swap_bonuses_source_user_id",
        "swap_bonuses",
        "source_user_id",
        "source_user_id IS NOT NULL",
    ),
    (
        "ix_id_card_checks_media_asset_id",
        "id_card_checks",
        "media_asset_id",
        "media_asset_id IS NOT NULL",
    ),
)
_REDUNDANT = ("ix_notifications_user_id", "notifications", "user_id", None)

_STORAGE: tuple[tuple[str, dict[str, str]], ...] = (
    (
        "outbox_events",
        {"autovacuum_vacuum_scale_factor": "0.02", "autovacuum_analyze_scale_factor": "0.05"},
    ),
    ("notifications", {"autovacuum_vacuum_scale_factor": "0.05"}),
    ("matches", {"autovacuum_vacuum_scale_factor": "0.05", "fillfactor": "85"}),
    ("duo_members", {"autovacuum_vacuum_scale_factor": "0.05", "fillfactor": "85"}),
    (
        "duo_messages",
        {
            "autovacuum_vacuum_insert_scale_factor": "0.05",
            "autovacuum_analyze_scale_factor": "0.02",
        },
    ),
    ("activity_runs", {"autovacuum_vacuum_scale_factor": "0.05"}),
)


def _build(name: str, table: str, column: str, where: str | None) -> None:
    """Builds one index, unless it's built already; an interrupted build is redone."""
    valid = op.get_bind().scalar(
        sa.text("SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass(:name)"),
        {"name": name},
    )
    if valid is False:
        op.drop_index(name, table_name=table, postgresql_concurrently=True, if_exists=True)
    op.create_index(
        name,
        table,
        [column],
        postgresql_where=sa.text(where) if where else None,
        postgresql_concurrently=True,
        if_not_exists=True,
    )


def upgrade() -> None:
    with op.get_context().autocommit_block():
        for index in _INDEXES:
            _build(*index)
        op.drop_index(
            _REDUNDANT[0], table_name=_REDUNDANT[1], postgresql_concurrently=True, if_exists=True
        )
    for table, options in _STORAGE:
        settings = ", ".join(f"{key} = {value}" for key, value in options.items())
        op.execute(f"ALTER TABLE {table} SET ({settings})")


def downgrade() -> None:
    for table, options in _STORAGE:
        op.execute(f"ALTER TABLE {table} RESET ({', '.join(options)})")
    with op.get_context().autocommit_block():
        _build(*_REDUNDANT)
        for name, table, _column, _where in reversed(_INDEXES):
            op.drop_index(name, table_name=table, postgresql_concurrently=True, if_exists=True)
