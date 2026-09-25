"""Discovery: an opaque public id per profile, and indexes for the feed's exclusions.

Other students refer to a profile by ``public_id`` (random), never by the account
id (a UUIDv7, which would reveal when someone joined). Existing profiles get one
from the column default.

Revision ID: 6e1b4d9a2f70
Revises: 3c7a9e2b5d14
Create Date: 2026-09-26 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "6e1b4d9a2f70"
down_revision: str | None = "3c7a9e2b5d14"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column(
            "public_id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
    )
    op.create_unique_constraint(op.f("uq_profiles_public_id"), "profiles", ["public_id"])
    # "Who reported whom" and "who blocked me" are checked for every candidate.
    op.create_index(
        op.f("ix_reports_reporter_id_subject_user_id"),
        "reports",
        ["reporter_id", "subject_user_id"],
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_reports_reporter_id_subject_user_id"), table_name="reports")
    op.drop_constraint(op.f("uq_profiles_public_id"), "profiles", type_="unique")
    op.drop_column("profiles", "public_id")
