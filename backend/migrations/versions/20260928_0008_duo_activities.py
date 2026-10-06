"""Duo activities (Phase 14).

- ``activity_runs``: one play of an activity. A partial unique index allows one
  open run per Duo and kind. ``content`` is what the server picked (question
  ids, options), never an answer; ``saved_at`` pins a first-hangout plan.
- ``activity_answers``: each member's sealed answer per round, encrypted by the
  application, unique per client command id (a retry can't answer twice).
- ``duo_moments``: something done together, one per (Duo, source key).

Revision ID: a4e7c2d9f610
Revises: 3f9c1d7e2b58
Create Date: 2026-09-28 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a4e7c2d9f610"
down_revision: str | None = "3f9c1d7e2b58"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "activity_runs",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "this_or_that",
                "would_you_rather",
                "two_truths",
                "guess_me",
                "our_questions",
                "first_hangout",
                "campus_bingo",
                "campus_memory",
                "song_swap",
                "movie_pick",
                name="activity_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "open",
                "ready",
                "completed",
                name="activity_run_status",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("started_by_id", sa.UUID(), nullable=False),
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("outcome", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("saved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.BigInteger(), server_default="1", nullable=False),
        sa.Column("ready_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("version >= 1", name=op.f("ck_activity_runs_version_positive")),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_activity_runs_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["started_by_id"],
            ["users.id"],
            name=op.f("fk_activity_runs_started_by_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activity_runs")),
    )
    op.create_index(
        "ix_activity_runs_match_id_updated_at",
        "activity_runs",
        ["match_id", "updated_at"],
        unique=False,
    )
    op.create_index(
        "uq_activity_runs_open_kind",
        "activity_runs",
        ["match_id", "kind"],
        unique=True,
        postgresql_where=sa.text("status <> 'completed'"),
    )
    op.create_table(
        "activity_answers",
        sa.Column("run_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("round_key", sa.String(length=40), nullable=False),
        sa.Column("client_command_id", sa.String(length=64), nullable=False),
        sa.Column("payload", sa.LargeBinary(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["activity_runs.id"],
            name=op.f("fk_activity_answers_run_id_activity_runs"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_activity_answers_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("run_id", "user_id", "round_key", name=op.f("pk_activity_answers")),
        sa.UniqueConstraint(
            "run_id",
            "user_id",
            "client_command_id",
            name=op.f("uq_activity_answers_run_id_user_id_client_command_id"),
        ),
    )
    op.create_table(
        "duo_moments",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "this_or_that",
                "would_you_rather",
                "two_truths",
                "guess_me",
                "our_questions",
                "first_hangout",
                "campus_bingo",
                "campus_memory",
                "song_swap",
                "movie_pick",
                "song_loved",
                "movie_night",
                name="moment_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("source_key", sa.String(length=80), nullable=False),
        sa.Column("run_id", sa.UUID(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_moments_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["activity_runs.id"],
            name=op.f("fk_duo_moments_run_id_activity_runs"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duo_moments")),
        sa.UniqueConstraint(
            "match_id", "source_key", name=op.f("uq_duo_moments_match_id_source_key")
        ),
    )
    op.create_index(
        "ix_duo_moments_match_id_created_at",
        "duo_moments",
        ["match_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_duo_moments_match_id_created_at", table_name="duo_moments")
    op.drop_table("duo_moments")
    op.drop_table("activity_answers")
    op.drop_index(
        "uq_activity_runs_open_kind",
        table_name="activity_runs",
        postgresql_where=sa.text("status <> 'completed'"),
    )
    op.drop_index("ix_activity_runs_match_id_updated_at", table_name="activity_runs")
    op.drop_table("activity_runs")
