"""Corrects the schema drift left by Phases 17 to 20.

Two things were declared on the models but never reached the database, so
``alembic check`` reported pending operations and one of them was a functional
break rather than a cosmetic one:

- ``reports.subject_type`` and ``moderation_cases.subject_type`` stayed
  ``VARCHAR(7)`` while ``ReportSubject`` gained ``'confession'`` (10
  characters). The check constraints were widened to allow the value, but the
  column could not hold it: reporting a confession failed with "value too long
  for type character varying(7)", so Phase 17's report-driven auto-hide could
  never fire.
- The foreign keys introduced for confessions, notifications and payment orders
  were not indexed, so each lookup by owner was a sequential scan of the table
  (the confessions wall reads by college on every open).

Revision ID: b4d9f0a71c62
Revises: f7c1d3e8a2b5
Create Date: 2026-10-17 00:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4d9f0a71c62"
down_revision: str | None = "f7c1d3e8a2b5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The longest member of ReportSubject ('confession') decides the width, the way
# SQLAlchemy sizes a non-native Enum column.
_SUBJECT_WIDTH = 10
_SUBJECT_WIDTH_BEFORE = 7

_SUBJECT_TABLES = ("reports", "moderation_cases")

_MISSING_INDEXES = (
    ("ix_confessions_author_id", "confessions", "author_id"),
    ("ix_confessions_college_id", "confessions", "college_id"),
    ("ix_notifications_user_id", "notifications", "user_id"),
    ("ix_payment_orders_user_id", "payment_orders", "user_id"),
)


def upgrade() -> None:
    for table in _SUBJECT_TABLES:
        op.alter_column(
            table,
            "subject_type",
            existing_type=sa.String(length=_SUBJECT_WIDTH_BEFORE),
            type_=sa.String(length=_SUBJECT_WIDTH),
            existing_nullable=False,
        )

    for name, table, column in _MISSING_INDEXES:
        op.create_index(op.f(name), table, [column], unique=False)


def downgrade() -> None:
    for name, table, _column in reversed(_MISSING_INDEXES):
        op.drop_index(op.f(name), table_name=table)

    # Narrowing again only succeeds once no 'confession' row is left, which is
    # the same condition Phase 17's own downgrade already depends on.
    for table in reversed(_SUBJECT_TABLES):
        op.alter_column(
            table,
            "subject_type",
            existing_type=sa.String(length=_SUBJECT_WIDTH),
            type_=sa.String(length=_SUBJECT_WIDTH_BEFORE),
            existing_nullable=False,
        )
