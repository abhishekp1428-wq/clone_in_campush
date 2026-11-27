"""Duo After dark: five activity and moment kinds, and each member's switch.

The five kinds join the activity, moment and invitation CHECK constraints, and
``duo_members.after_dark`` (default off) is each member's own switch. Downgrade
removes the kinds' rows and the column before restoring the Wave 2 constraints.

Revision ID: 3b9e6d2c7a41
Revises: af500cacadf8
Create Date: 2026-11-26 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3b9e6d2c7a41"
down_revision: str | None = "af500cacadf8"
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
)
_NEW = (
    "who_more_likely_after_dark",
    "never_have_i_ever_after_dark",
    "truth_or_dare",
    "egg_race",
    "swim_team",
)
_ACTIVITIES_AFTER = (*_ACTIVITIES_BEFORE, *_NEW)
_MOMENTS_BEFORE = (*_ACTIVITIES_BEFORE, "song_loved", "movie_night")
_MOMENTS_AFTER = (*_ACTIVITIES_AFTER, "song_loved", "movie_night")

_COLUMNS = (
    ("activity_runs", "kind", "activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
    ("duo_moments", "kind", "moment_kind", _MOMENTS_BEFORE, _MOMENTS_AFTER),
    (
        "duo_invitations",
        "activity",
        "invitation_activity_kind",
        _ACTIVITIES_BEFORE,
        _ACTIVITIES_AFTER,
    ),
)


def _in(column: str, values: Sequence[str]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _recreate(index: int) -> None:
    for table, column, name, *lists in _COLUMNS:
        constraint = op.f(f"ck_{table}_{name}")
        op.drop_constraint(constraint, table, type_="check")
        op.create_check_constraint(constraint, table, _in(column, lists[index]))


def upgrade() -> None:
    _recreate(1)
    op.add_column(
        "duo_members",
        sa.Column("after_dark", sa.Boolean(), server_default="false", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("duo_members", "after_dark")
    new = ", ".join(repr(value) for value in _NEW)
    op.execute(f"DELETE FROM activity_runs WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_moments WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_invitations WHERE activity IN ({new})")
    _recreate(0)
