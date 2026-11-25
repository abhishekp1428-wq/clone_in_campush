"""Duo games, wave 2: five new activity kinds and moment kinds.

The five kinds join the activity, moment and invitation CHECK constraints.
Downgrade removes their rows before restoring the Wave 1 constraints.

Revision ID: af500cacadf8
Revises: c4d8f21a9e65
Create Date: 2026-11-21 09:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "af500cacadf8"
down_revision: str | None = "c4d8f21a9e65"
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
)
_NEW = ("tic_tac_toe", "dots_and_boxes", "drop_four", "petals", "rough_sketch")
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


def downgrade() -> None:
    new = ", ".join(repr(value) for value in _NEW)
    op.execute(f"DELETE FROM activity_runs WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_moments WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_invitations WHERE activity IN ({new})")
    _recreate(0)
