"""A student whose college hasn't given them an address yet can still join.

Until now a code was only sent to an address on an active college domain, so a
first-year still waiting for their college account simply could not sign up. Any
address can now create an account, and the college is proven the other way
round: by the photograph of a college ID that an operator already reviews.

- ``membership_method`` gains ``id_card``: a membership an operator granted from
  that photograph rather than from the address.
- ``users.phone``: optional, encrypted, and nothing can be signed in with it. It
  is a way to reach a student about their ID check, not a way in.

Nothing is loosened by this. Membership is still the gate on every member-only
endpoint, and an account with no membership can sign in and see nothing.

Revision ID: d9a4e17c82b5
Revises: c7d1a93b6e42
Create Date: 2026-11-15 01:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d9a4e17c82b5"
down_revision: str | None = "c7d1a93b6e42"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The two tables name the same enum differently ("membership_method" and
# "verification_method"), so their check constraints are named differently too.
_METHOD_TABLES = (
    ("college_memberships", "ck_college_memberships_membership_method"),
    ("college_verifications", "ck_college_verifications_verification_method"),
)
_WITH_CARD = ("email_otp", "google_hd", "id_card")
_WITHOUT_CARD = ("email_otp", "google_hd")


def _methods(values: Sequence[str]) -> None:
    listed = ", ".join(f"'{value}'" for value in values)
    for table, constraint in _METHOD_TABLES:
        op.drop_constraint(op.f(constraint), table, type_="check")
        op.create_check_constraint(op.f(constraint), table, f"method IN ({listed})")


def upgrade() -> None:
    _methods(_WITH_CARD)
    # Encrypted at rest like every other private field, so a database dump does
    # not hand over students' phone numbers.
    op.add_column("users", sa.Column("phone", sa.LargeBinary(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "phone")
    # Only once no membership was granted from a card.
    op.execute(sa.text("DELETE FROM college_verifications WHERE method = 'id_card'"))
    op.execute(sa.text("DELETE FROM college_memberships WHERE method = 'id_card'"))
    _methods(_WITHOUT_CARD)
