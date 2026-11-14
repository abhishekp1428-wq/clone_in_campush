"""Confessions is gone: the anonymous wall, and everything that pointed at it.

The feature was removed from the product, so its tables go with it rather than
sitting in the schema as something nobody reads.

Reports and moderation cases about a confession are deleted too. They describe
content that no longer exists, so a moderator opening one would be shown an
empty case with no way to judge it; the audit log keeps the record of any action
already taken. Nothing else references these rows.

``report_subject`` is a VARCHAR with a check constraint rather than a native
PostgreSQL enum, so ``confession`` can be taken out of it properly: the
constraint is rebuilt without it, and the column goes back to the seven
characters it was before 0011 widened it to hold the longer word.

Revision ID: b4c8e02f7a19
Revises: f2b7c41d9ae6
Create Date: 2026-11-14 23:10:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4c8e02f7a19"
down_revision: str | None = "f2b7c41d9ae6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SUBJECT_TABLES = (
    ("reports", "ck_reports_report_subject"),
    ("moderation_cases", "ck_moderation_cases_report_subject"),
)
# 'confession' was the longest member and set the width in 0011; 'profile' and
# 'message' are the longest left.
_WIDTH_WITH_CONFESSION = 10
_WIDTH_WITHOUT = 7


def _subjects(values: Sequence[str], width: int, existing_width: int) -> None:
    listed = ", ".join(f"'{value}'" for value in values)
    for table, constraint in _SUBJECT_TABLES:
        op.drop_constraint(op.f(constraint), table, type_="check")
        op.alter_column(
            table,
            "subject_type",
            existing_type=sa.String(length=existing_width),
            type_=sa.String(length=width),
            existing_nullable=False,
        )
        op.create_check_constraint(op.f(constraint), table, f"subject_type IN ({listed})")


def upgrade() -> None:
    # Cases first: reports point at them, and a case left behind would be
    # unopenable.
    op.execute(
        sa.text(
            "DELETE FROM moderation_actions WHERE case_id IN "
            "(SELECT id FROM moderation_cases WHERE subject_type = 'confession')"
        )
    )
    op.execute(sa.text("DELETE FROM reports WHERE subject_type = 'confession'"))
    op.execute(sa.text("DELETE FROM moderation_cases WHERE subject_type = 'confession'"))

    # Only once no row can hold it.
    _subjects(("profile", "duo", "message", "post"), _WIDTH_WITHOUT, _WIDTH_WITH_CONFESSION)

    op.drop_table("confession_loves")
    op.drop_table("confessions")


def downgrade() -> None:
    """Puts the tables back exactly as 0010 and 0011 built them, and empty.

    What was written on the wall does not come back — dropping it is the point —
    but the schema must restore faithfully, because the test suite rebuilds the
    database by walking every migration down to base and up again.
    """
    op.create_table(
        "confessions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("college_id", sa.UUID(), nullable=False),
        sa.Column("author_id", sa.UUID(), nullable=False),
        sa.Column("text", sa.String(length=280), nullable=False),
        sa.Column("loves_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("report_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(
            "loves_count >= 0", name=op.f("ck_confessions_loves_count_non_negative")
        ),
        sa.CheckConstraint(
            "report_count >= 0", name=op.f("ck_confessions_report_count_non_negative")
        ),
        sa.CheckConstraint(
            "length(text) >= 10 AND length(text) <= 280",
            name=op.f("ck_confessions_text_length_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["users.id"],
            name=op.f("fk_confessions_author_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["college_id"],
            ["colleges.id"],
            name=op.f("fk_confessions_college_id_colleges"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_confessions")),
    )
    op.create_index(
        "ix_confessions_author_id_created_at",
        "confessions",
        ["author_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_confessions_college_id_created_at",
        "confessions",
        ["college_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_confessions_college_id_loves_count",
        "confessions",
        ["college_id", "loves_count", "created_at"],
        unique=False,
    )
    # Added by 0011, which found the single-column indexes missing.
    op.create_index("ix_confessions_author_id", "confessions", ["author_id"], unique=False)
    op.create_index("ix_confessions_college_id", "confessions", ["college_id"], unique=False)

    op.create_table(
        "confession_loves",
        sa.Column("confession_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["confession_id"],
            ["confessions.id"],
            name=op.f("fk_confession_loves_confession_id_confessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_confession_loves_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("confession_id", "user_id", name=op.f("pk_confession_loves")),
    )
    op.create_index("ix_confession_loves_user_id", "confession_loves", ["user_id"], unique=False)

    _subjects(
        ("profile", "duo", "message", "confession", "post"),
        _WIDTH_WITH_CONFESSION,
        _WIDTH_WITHOUT,
    )
