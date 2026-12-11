"""Five Duo games removed: Two Truths, Campus Bingo, Stone Paper Scissors, Drop Four
and Egg Race.

The owner's decision (2026-12-11). Their runs (and, with them, the answers), the
moments they left, and invitations to play them are deleted; then the activity,
moment and invitation CHECK constraints stop allowing them.

Downgrade allows the five kinds again. The deleted rows can't come back.

Revision ID: 9c4e1a7b3d52
Revises: 3b9d6f2e8a41
Create Date: 2026-12-11 12:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "9c4e1a7b3d52"
down_revision: str | None = "3b9d6f2e8a41"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_REMOVED = ("two_truths", "campus_bingo", "stone_paper_scissors", "drop_four", "egg_race")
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
    "chess",
    "ludo",
    "quiz_battle",
    "word_battle",
)
_ACTIVITIES_AFTER = tuple(kind for kind in _ACTIVITIES_BEFORE if kind not in _REMOVED)
_MOMENTS_BEFORE = (*_ACTIVITIES_BEFORE, "song_loved", "movie_night")
_MOMENTS_AFTER = (*_ACTIVITIES_AFTER, "song_loved", "movie_night")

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
)


def _in(column: str, values: Sequence[str]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _checks(index: int) -> None:
    for table, column, name, *lists in _CHECKS:
        constraint = op.f(f"ck_{table}_{name}")
        op.drop_constraint(constraint, table, type_="check")
        op.create_check_constraint(constraint, table, _in(column, lists[index]))


def upgrade() -> None:
    removed = ", ".join(repr(kind) for kind in _REMOVED)
    op.execute(f"DELETE FROM duo_invitations WHERE activity IN ({removed})")
    op.execute(f"DELETE FROM duo_moments WHERE kind IN ({removed})")
    # Their answers go with them (ON DELETE CASCADE).
    op.execute(f"DELETE FROM activity_runs WHERE kind IN ({removed})")
    _checks(1)


def downgrade() -> None:
    _checks(0)
