"""One campus, one kind of address, and no phone numbers.

Migration 0025 opened sign-up to any address, with a photograph of a college ID
as the proof of campus and an optional phone number for reaching the student
while an operator looked at it. The team has since settled the opposite rule
for launch: Campus Crush is open to MITS Gwalior, and the address the campus
issues is the only way in. The ID card is still asked for and still reviewed —
it proves *who* the student is — but it no longer decides which campus they're
at, because their address already did.

So this undoes both halves of 0025:

- ``membership_method`` loses ``id_card``. A membership is granted by a proven
  address and nothing else, which is what the column said before and says
  again. Any row that holds the value belongs to someone who could not sign in
  under the new rule anyway, so it goes with it.
- ``users.phone`` is dropped. A number was only ever collected so somebody
  could be told their card had been approved; nobody waits on that now, and a
  field of students' phone numbers that nothing reads is a liability, not an
  asset. Nothing could ever sign in with it, so nothing is lost but the data.

Revision ID: a3c5d81e40f7
Revises: e2f6b81c4d37
Create Date: 2026-11-16 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a3c5d81e40f7"
down_revision: str | None = "e2f6b81c4d37"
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
    # The verification record first: it points at the membership.
    op.execute(sa.text("DELETE FROM college_verifications WHERE method = 'id_card'"))
    op.execute(sa.text("DELETE FROM college_memberships WHERE method = 'id_card'"))
    _methods(_WITHOUT_CARD)
    op.drop_column("users", "phone")


def downgrade() -> None:
    op.add_column("users", sa.Column("phone", sa.LargeBinary(), nullable=True))
    _methods(_WITH_CARD)
