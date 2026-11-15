"""A handle belongs to a campus, not to the whole product.

``profiles.username`` was unique across every college, so the first student
anywhere to take ``@rahul`` took it from everybody. That is the wrong shape for
a product that is one college at a time: the two never meet, neither can see
the other, and the one who arrived second is refused a name for a reason they
cannot be shown — the refusal itself is the only way they learn that somebody,
somewhere, exists.

A unique index cannot span two tables, so the campus comes to the profile:

- ``profiles.college_id``, backfilled from ``college_memberships`` and then
  required. ``record_membership`` writes both from then on, so they move
  together.
- The global unique on ``username`` is replaced by one on
  ``(college_id, username)``.

Safe in both directions: every handle unique everywhere is also unique within
each campus, so this never fails on existing rows, and the downgrade can only
fail if two campuses have by then taken the same handle, which is exactly the
state the old index forbade.

Revision ID: b7f29c4e1a35
Revises: a3c5d81e40f7
Create Date: 2026-11-16 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7f29c4e1a35"
down_revision: str | None = "a3c5d81e40f7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("profiles", sa.Column("college_id", sa.UUID(as_uuid=True), nullable=True))
    # Every profile has a membership: onboarding is behind the member-only
    # guard, so one cannot be written without one. A row that somehow has none
    # stops this migration rather than being quietly given a campus.
    op.execute(
        sa.text(
            "UPDATE profiles SET college_id = m.college_id "
            "FROM college_memberships m WHERE m.user_id = profiles.user_id"
        )
    )
    op.alter_column("profiles", "college_id", existing_type=sa.UUID(as_uuid=True), nullable=False)
    op.create_foreign_key(
        op.f("fk_profiles_college_id_colleges"),
        "profiles",
        "colleges",
        ["college_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.drop_constraint(op.f("uq_profiles_username"), "profiles", type_="unique")
    op.create_unique_constraint(
        op.f("uq_profiles_college_id_username"), "profiles", ["college_id", "username"]
    )


def downgrade() -> None:
    op.drop_constraint(op.f("uq_profiles_college_id_username"), "profiles", type_="unique")
    op.create_unique_constraint(op.f("uq_profiles_username"), "profiles", ["username"])
    op.drop_constraint(op.f("fk_profiles_college_id_colleges"), "profiles", type_="foreignkey")
    op.drop_column("profiles", "college_id")
