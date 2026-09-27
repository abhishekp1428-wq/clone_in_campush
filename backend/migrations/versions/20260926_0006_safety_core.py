"""Safety core and the Duo on the server (Phase 11).

- ``users.status`` gains ``banned``.
- A match is its Duo: ``matches`` gains ``version``, ``end_reason`` and
  ``ended_by_id``; ``duo_members`` holds each person's own state (backfilled for
  every existing match).
- Reports can be about a Duo, and are grouped into ``moderation_cases`` (one open
  case per subject; existing open reports get theirs). Decisions are
  ``moderation_actions``.
- ``outbox_events``: events committed with the change they describe.

Revision ID: 8d2f5a1c7e93
Revises: 6e1b4d9a2f70
Create Date: 2026-09-26 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "8d2f5a1c7e93"
down_revision: str | None = "6e1b4d9a2f70"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ACTION_KINDS = ("dismiss", "warn", "remove_content", "suspend", "ban", "restore")


def _values(values: Sequence[str]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def _replace_check(table: str, name: str, column: str, values: Sequence[str]) -> None:
    op.drop_constraint(op.f(name), table, type_="check")
    op.create_check_constraint(op.f(name), table, f"{column} IN ({_values(values)})")


def _enum(name: str, *values: str) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def upgrade() -> None:
    _replace_check(
        "users", "ck_users_user_status", "status", ("active", "suspended", "banned", "deleted")
    )
    _replace_check("reports", "ck_reports_report_subject", "subject_type", ("profile", "duo"))

    # --- the Duo ------------------------------------------------------------------------------
    op.add_column(
        "matches", sa.Column("version", sa.BigInteger(), server_default="1", nullable=False)
    )
    op.add_column("matches", sa.Column("end_reason", sa.String(length=9), nullable=True))
    op.add_column("matches", sa.Column("ended_by_id", sa.UUID(), nullable=True))
    op.create_check_constraint(
        op.f("ck_matches_match_end_reason"),
        "matches",
        "end_reason IN ('unmatched', 'blocked', 'banned')",
    )
    op.create_check_constraint(op.f("ck_matches_version_positive"), "matches", "version >= 1")
    op.create_foreign_key(
        op.f("fk_matches_ended_by_id_users"),
        "matches",
        "users",
        ["ended_by_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "duo_members",
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("moments_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("muted", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_members_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_duo_members_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("match_id", "user_id", name=op.f("pk_duo_members")),
    )
    op.create_index("ix_duo_members_user_id", "duo_members", ["user_id"], unique=False)
    op.execute(
        "INSERT INTO duo_members (match_id, user_id, muted) "
        "SELECT id, user_low_id, false FROM matches "
        "UNION ALL SELECT id, user_high_id, false FROM matches"
    )

    # --- moderation ---------------------------------------------------------------------------
    op.create_table(
        "moderation_cases",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("subject_type", _enum("report_subject", "profile", "duo"), nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("subject_user_id", sa.UUID(), nullable=True),
        sa.Column("status", _enum("case_status", "open", "closed"), nullable=False),
        sa.Column("report_count", sa.Integer(), nullable=False),
        sa.Column("resolution", _enum("moderation_action_kind", *ACTION_KINDS), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["subject_user_id"],
            ["users.id"],
            name=op.f("fk_moderation_cases_subject_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_moderation_cases")),
    )
    op.create_index(
        "uq_moderation_cases_open_subject",
        "moderation_cases",
        ["subject_type", "subject_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )
    op.create_index(
        "ix_moderation_cases_status_updated_at",
        "moderation_cases",
        ["status", "updated_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_moderation_cases_subject_user_id"),
        "moderation_cases",
        ["subject_user_id"],
        unique=False,
    )

    op.create_table(
        "moderation_actions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("case_id", sa.UUID(), nullable=True),
        sa.Column("target_user_id", sa.UUID(), nullable=True),
        sa.Column("action", _enum("moderation_action_kind", *ACTION_KINDS), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("content_ref", sa.String(length=80), nullable=True),
        sa.Column("actor_user_id", sa.UUID(), nullable=True),
        sa.Column("actor_label", sa.String(length=100), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_moderation_actions_actor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["case_id"],
            ["moderation_cases.id"],
            name=op.f("fk_moderation_actions_case_id_moderation_cases"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["target_user_id"],
            ["users.id"],
            name=op.f("fk_moderation_actions_target_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_moderation_actions")),
    )
    op.create_index(
        op.f("ix_moderation_actions_case_id"), "moderation_actions", ["case_id"], unique=False
    )
    op.create_index(
        "ix_moderation_actions_target_user_id",
        "moderation_actions",
        ["target_user_id"],
        unique=False,
    )

    op.add_column("reports", sa.Column("case_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_reports_case_id_moderation_cases"),
        "reports",
        "moderation_cases",
        ["case_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_reports_case_id"), "reports", ["case_id"], unique=False)
    # Every subject with open reports gets its open case.
    op.execute(
        "INSERT INTO moderation_cases "
        "(id, subject_type, subject_id, subject_user_id, status, report_count, "
        "created_at, updated_at) "
        "SELECT gen_random_uuid(), subject_type, subject_id, min(subject_user_id::text)::uuid, "
        "'open', count(*), min(created_at), max(created_at) "
        "FROM reports WHERE status = 'open' GROUP BY subject_type, subject_id"
    )
    op.execute(
        "UPDATE reports SET case_id = c.id FROM moderation_cases c "
        "WHERE reports.status = 'open' AND c.status = 'open' "
        "AND c.subject_type = reports.subject_type AND c.subject_id = reports.subject_id"
    )

    # --- the outbox ---------------------------------------------------------------------------
    op.create_table(
        "outbox_events",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("topic", sa.String(length=64), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "available_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("failed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=200), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_outbox_events")),
    )
    op.create_index(
        "ix_outbox_events_pending",
        "outbox_events",
        ["available_at"],
        unique=False,
        postgresql_where=sa.text("dispatched_at IS NULL AND failed_at IS NULL"),
    )
    op.create_index(
        "ix_outbox_events_dispatched_at", "outbox_events", ["dispatched_at"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_outbox_events_dispatched_at", table_name="outbox_events")
    op.drop_index("ix_outbox_events_pending", table_name="outbox_events")
    op.drop_table("outbox_events")

    op.drop_index(op.f("ix_reports_case_id"), table_name="reports")
    op.drop_constraint(op.f("fk_reports_case_id_moderation_cases"), "reports", type_="foreignkey")
    op.drop_column("reports", "case_id")
    op.drop_index("ix_moderation_actions_target_user_id", table_name="moderation_actions")
    op.drop_index(op.f("ix_moderation_actions_case_id"), table_name="moderation_actions")
    op.drop_table("moderation_actions")
    op.drop_index(op.f("ix_moderation_cases_subject_user_id"), table_name="moderation_cases")
    op.drop_index("ix_moderation_cases_status_updated_at", table_name="moderation_cases")
    op.drop_index("uq_moderation_cases_open_subject", table_name="moderation_cases")
    op.drop_table("moderation_cases")

    op.drop_index("ix_duo_members_user_id", table_name="duo_members")
    op.drop_table("duo_members")
    op.drop_constraint(op.f("fk_matches_ended_by_id_users"), "matches", type_="foreignkey")
    op.drop_constraint(op.f("ck_matches_version_positive"), "matches", type_="check")
    op.drop_constraint(op.f("ck_matches_match_end_reason"), "matches", type_="check")
    op.drop_column("matches", "ended_by_id")
    op.drop_column("matches", "end_reason")
    op.drop_column("matches", "version")

    # Rows using the new values can't go back: they keep the old meaning.
    op.execute("DELETE FROM reports WHERE subject_type = 'duo'")
    _replace_check("reports", "ck_reports_report_subject", "subject_type", ("profile",))
    op.execute("UPDATE users SET status = 'suspended' WHERE status = 'banned'")
    _replace_check("users", "ck_users_user_status", "status", ("active", "suspended", "deleted"))
