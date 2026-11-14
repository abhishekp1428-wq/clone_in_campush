"""A standing sign-in code for one provisioned account, for a payment reviewer.

Razorpay will not enable live payments until someone there has opened the app
and seen the checkout, and sign-in here is a code emailed to a verified college
address — which a reviewer has no way to receive.

- ``reviewer_access``: one row per provisioned account. It holds only an HMAC of
  the code, the date it stops working, who granted it and whether it has been
  used. No row means no such sign-in exists for any address, which is how every
  deployment starts.
- ``otp_challenges.reviewer_access_id``: marks a challenge as carrying that
  standing code, so verification knows not to look the address up as a college
  one, and the sign-in is recorded as what it was.

Revision ID: f2b7c41d9ae6
Revises: c3d9b7e15a42
Create Date: 2026-11-14 20:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2b7c41d9ae6"
down_revision: str | None = "c3d9b7e15a42"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "reviewer_access",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("granted_by", sa.String(length=320), nullable=False),
        sa.Column("note", sa.String(length=200), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("uses", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("failed_attempts", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_reviewer_access_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reviewer_access")),
        # `email` is unique through its index below, the way the model declares
        # it; a constraint here as well would be a second, redundant one.
        sa.UniqueConstraint("user_id", name=op.f("uq_reviewer_access_user_id")),
    )
    op.create_index(op.f("ix_reviewer_access_email"), "reviewer_access", ["email"], unique=True)

    op.add_column("otp_challenges", sa.Column("reviewer_access_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_otp_challenges_reviewer_access_id_reviewer_access"),
        "otp_challenges",
        "reviewer_access",
        ["reviewer_access_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_otp_challenges_reviewer_access_id_reviewer_access"),
        "otp_challenges",
        type_="foreignkey",
    )
    op.drop_column("otp_challenges", "reviewer_access_id")
    op.drop_index(op.f("ix_reviewer_access_email"), table_name="reviewer_access")
    op.drop_table("reviewer_access")
