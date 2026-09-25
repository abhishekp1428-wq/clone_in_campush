"""Allow a third profile prompt.

Onboarding asks for two prompts; Edit profile lets a student add a third (the
app's MAX_PROMPTS). The Phase 2 constraint allowed positions 1 and 2 only.

Revision ID: 8d4e2f1a9c3b
Revises: 5b0c8e1d2a47
Create Date: 2026-09-25 12:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "8d4e2f1a9c3b"
down_revision: str | None = "5b0c8e1d2a47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(op.f("ck_profile_prompts_position_range"), "profile_prompts", type_="check")
    op.create_check_constraint(
        op.f("ck_profile_prompts_position_range"), "profile_prompts", "position BETWEEN 1 AND 3"
    )


def downgrade() -> None:
    op.execute("DELETE FROM profile_prompts WHERE position = 3")
    op.drop_constraint(op.f("ck_profile_prompts_position_range"), "profile_prompts", type_="check")
    op.create_check_constraint(
        op.f("ck_profile_prompts_position_range"), "profile_prompts", "position IN (1, 2)"
    )
