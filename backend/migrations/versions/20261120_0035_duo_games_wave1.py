"""Duo games, wave 1: five new activity kinds and moment kinds.

``activity_runs.kind``, ``duo_moments.kind`` and ``duo_invitations.activity``
are VARCHAR with a named CHECK constraint (not a native enum). Each is widened
to 40 characters, so a longer kind later needs only a new CHECK, and the
constraint is recreated with the five new kinds: ``who_more_likely``,
``never_have_i_ever``, ``stone_paper_scissors``, ``name_place_animal_thing``
and ``book_cricket``.

Downgrade removes the rows of the new kinds first (their answers go with the
runs), since the old constraint could not hold them.

Revision ID: c4d8f21a9e65
Revises: b7e3c91d4f20
Create Date: 2026-11-20 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4d8f21a9e65"
down_revision: str | None = "b7e3c91d4f20"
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
)
_NEW = (
    "who_more_likely",
    "never_have_i_ever",
    "stone_paper_scissors",
    "name_place_animal_thing",
    "book_cricket",
)
_ACTIVITIES_AFTER = (*_ACTIVITIES_BEFORE, *_NEW)
_MOMENTS_BEFORE = (*_ACTIVITIES_BEFORE, "song_loved", "movie_night")
_MOMENTS_AFTER = (*_ACTIVITIES_AFTER, "song_loved", "movie_night")

# (table, column, constraint name as the naming convention made it, before, after)
_COLUMNS = (
    ("activity_runs", "kind", "activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
    ("duo_moments", "kind", "moment_kind", _MOMENTS_BEFORE, _MOMENTS_AFTER),
    ("duo_invitations", "activity", "invitation_activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
)


def _in(column: str, values: Sequence[str]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _widen(length: int) -> None:
    for table, column, _, _, _ in _COLUMNS:
        op.alter_column(
            table,
            column,
            existing_type=sa.String(),
            type_=sa.String(length=length),
            existing_nullable=table == "duo_invitations",
        )


def _recreate(index: int) -> None:
    for table, column, name, *lists in _COLUMNS:
        constraint = op.f(f"ck_{table}_{name}")
        op.drop_constraint(constraint, table, type_="check")
        op.create_check_constraint(constraint, table, _in(column, lists[index]))


def upgrade() -> None:
    _widen(40)
    _recreate(1)


def downgrade() -> None:
    new = ", ".join(repr(value) for value in _NEW)
    op.execute(f"DELETE FROM activity_runs WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_moments WHERE kind IN ({new})")
    op.execute(f"DELETE FROM duo_invitations WHERE activity IN ({new})")
    _recreate(0)
    for table, column, name, before, _ in _COLUMNS:
        longest = max(len(value) for value in before)
        op.alter_column(
            table,
            column,
            existing_type=sa.String(length=40),
            type_=sa.String(length=longest),
            existing_nullable=table == "duo_invitations",
        )
