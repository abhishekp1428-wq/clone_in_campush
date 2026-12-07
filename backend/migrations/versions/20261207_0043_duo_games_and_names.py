"""Duo games, Duo names, the leaderboard, and Epidemic Sound songs in the Music Room.

Abhishek's Campus Games become four Duo games (chess, ludo, quiz_battle,
word_battle): they join the activity, moment and invitation CHECK constraints, and
his campus-wide game tables (revision 8e4a9c2f1b05) go. A Duo gets a name both
members agree on (``duo_names``, and ``duo_name_proposals`` while one waits), each
member gets their own two leaderboard switches, and a Duo name can be reported.

Downgrade removes the new kinds' rows and the names, then puts the campus game
tables back as 8e4a9c2f1b05 made them.

Revision ID: 0ef1a4668fd3
Revises: 8e4a9c2f1b05
Create Date: 2026-12-07 18:00:00.000000
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from types import ModuleType

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0ef1a4668fd3"
down_revision: str | None = "8e4a9c2f1b05"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_ACTIVITIES_BEFORE = (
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
    "who_more_likely",
    "never_have_i_ever",
    "stone_paper_scissors",
    "name_place_animal_thing",
    "book_cricket",
    "tic_tac_toe",
    "dots_and_boxes",
    "drop_four",
    "petals",
    "rough_sketch",
    "who_more_likely_after_dark",
    "never_have_i_ever_after_dark",
    "truth_or_dare",
    "egg_race",
    "swim_team",
)
_NEW = ("chess", "ludo", "quiz_battle", "word_battle")
_ACTIVITIES_AFTER = (*_ACTIVITIES_BEFORE, *_NEW)
_MOMENTS_BEFORE = (*_ACTIVITIES_BEFORE, "song_loved", "movie_night")
_MOMENTS_AFTER = (*_ACTIVITIES_AFTER, "song_loved", "movie_night")
_SUBJECTS_BEFORE = ("profile", "duo", "message", "post")
_SUBJECTS_AFTER = (*_SUBJECTS_BEFORE, "duo_name")

_CHECKS = (
    ("activity_runs", "kind", "activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
    ("duo_moments", "kind", "moment_kind", _MOMENTS_BEFORE, _MOMENTS_AFTER),
    (
        "duo_invitations",
        "activity",
        "invitation_activity_kind",
        _ACTIVITIES_BEFORE,
        _ACTIVITIES_AFTER,
    ),
    ("reports", "subject_type", "report_subject", _SUBJECTS_BEFORE, _SUBJECTS_AFTER),
    ("moderation_cases", "subject_type", "report_subject", _SUBJECTS_BEFORE, _SUBJECTS_AFTER),
)


def _campus_games() -> ModuleType:
    """Revision 8e4a9c2f1b05, whose upgrade made the campus game tables and whose
    downgrade removes them: used both ways, so their shape is written down once."""
    path = Path(__file__).with_name("20261207_0042_campus_games.py")
    spec = importlib.util.spec_from_file_location("campus_games_0042", path)
    if spec is None or spec.loader is None:  # pragma: no cover - the file ships with this one
        raise RuntimeError("revision 8e4a9c2f1b05 is missing")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _in(column: str, values: Sequence[str]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _checks(index: int) -> None:
    for table, column, name, *lists in _CHECKS:
        constraint = op.f(f"ck_{table}_{name}")
        op.drop_constraint(constraint, table, type_="check")
        op.create_check_constraint(constraint, table, _in(column, lists[index]))


def _subject_width(width: int) -> None:
    """The report subject columns are as wide as their longest value ("duo_name": 8)."""
    for table in ("reports", "moderation_cases"):
        op.alter_column(
            table,
            "subject_type",
            type_=sa.String(length=width),
            existing_type=sa.String(length=15 - width),
            existing_nullable=False,
        )


def upgrade() -> None:
    _campus_games().downgrade()
    _subject_width(8)
    _checks(1)
    op.create_table(
        "duo_names",
        sa.Column("match_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("college_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=24), nullable=False),
        sa.Column("name_key", sa.String(length=48), nullable=False),
        sa.Column("named_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("report_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["college_id"],
            ["colleges.id"],
            name=op.f("fk_duo_names_college_id_colleges"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_names_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["named_by_id"],
            ["users.id"],
            name=op.f("fk_duo_names_named_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("match_id", name=op.f("pk_duo_names")),
        sa.UniqueConstraint("college_id", "name_key", name=op.f("uq_duo_names_college_id_name_key")),
    )
    op.create_table(
        "duo_name_proposals",
        sa.Column("match_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=24), nullable=False),
        sa.Column("name_key", sa.String(length=48), nullable=False),
        sa.Column("proposed_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_name_proposals_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["proposed_by_id"],
            ["users.id"],
            name=op.f("fk_duo_name_proposals_proposed_by_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("match_id", name=op.f("pk_duo_name_proposals")),
    )
    op.add_column(
        "duo_members",
        sa.Column("board_hidden", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column(
        "duo_members",
        sa.Column("board_show_name", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column("duo_queue_items", sa.Column("title", sa.String(length=200), nullable=True))
    op.add_column("duo_queue_items", sa.Column("artist", sa.String(length=200), nullable=True))
    op.add_column("duo_queue_items", sa.Column("duration_ms", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.execute("DELETE FROM duo_queue_items WHERE track_id LIKE 'es:%'")
    for column in ("duration_ms", "artist", "title"):
        op.drop_column("duo_queue_items", column)
    op.drop_column("duo_members", "board_show_name")
    op.drop_column("duo_members", "board_hidden")
    op.drop_table("duo_name_proposals")
    op.drop_table("duo_names")
    new = ", ".join(repr(value) for value in _NEW)
    op.execute(f"DELETE FROM activity_runs WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_moments WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_invitations WHERE activity IN ({new})")
    op.execute("DELETE FROM reports WHERE subject_type = 'duo_name'")
    op.execute("DELETE FROM moderation_cases WHERE subject_type = 'duo_name'")
    _checks(0)
    _subject_width(7)
    _campus_games().upgrade()
