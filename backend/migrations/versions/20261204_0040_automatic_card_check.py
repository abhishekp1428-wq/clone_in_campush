"""Automatic card check, face references, and the start of everyone's new check.

* ``users.id_verified_at``: set when the server approves the student's card.
* ``student_records``: what an approved card says, each field encrypted.
* ``face_references``: the live check's face, as encrypted numbers.

The reset agreed for the testing phase (2026-12-04):

* every stored ID and library card photo is marked deleted, so the media
  sweeper removes it from storage within minutes;
* checks still waiting for an operator are closed as replaced;
* every student does the live check again (``human_verified_at`` cleared), so
  each gets a face reference, and then the new card check.

Downgrade drops the new tables and column. The reset itself can't be undone:
the photos are gone and nobody kept who had passed.

Revision ID: 7d2e4b8c1a90
Revises: 5c1f0e9a7b23
Create Date: 2026-12-04 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "7d2e4b8c1a90"
down_revision: str | None = "5c1f0e9a7b23"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("id_verified_at", sa.DateTime(timezone=True), nullable=True))

    op.create_table(
        "student_records",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "college_id",
                "library_card",
                name="student_record_kind",
                native_enum=False,
                create_constraint=True,
                length=12,
            ),
            nullable=False,
        ),
        sa.Column("roll_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("roll_number", sa.LargeBinary(), nullable=False),
        sa.Column("name", sa.LargeBinary(), nullable=False),
        sa.Column("father_name", sa.LargeBinary(), nullable=True),
        sa.Column("course", sa.LargeBinary(), nullable=True),
        sa.Column("branch", sa.LargeBinary(), nullable=True),
        sa.Column("date_of_birth", sa.LargeBinary(), nullable=False),
        sa.Column("date_of_birth_from_card", sa.Boolean(), nullable=False),
        sa.Column("mobile", sa.LargeBinary(), nullable=True),
        sa.Column("father_mobile", sa.LargeBinary(), nullable=True),
        sa.Column("valid_until", sa.LargeBinary(), nullable=False),
        sa.Column("card_valid_until", sa.Date(), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_student_records_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_student_records")),
        sa.UniqueConstraint("roll_fingerprint", name=op.f("uq_student_records_roll_fingerprint")),
    )

    op.create_table(
        "face_references",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reference", sa.LargeBinary(), nullable=False),
        sa.Column("model", sa.String(length=40), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_face_references_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_face_references")),
    )

    # A photo that didn't show the student was taken off: they are told.
    op.drop_constraint(
        op.f("ck_notifications_notification_kind"), "notifications", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_notifications_notification_kind"),
        "notifications",
        "kind IN ('match', 'like', 'message', 'invitation', 'moment', 'campus', 'bonus', "
        "'profile')",
    )

    # --- the testing-phase reset ---------------------------------------------------------
    op.execute(
        "UPDATE media_assets SET status = 'deleted', deleted_at = now(), updated_at = now() "
        "WHERE purpose = 'id_card' AND status <> 'deleted'"
    )
    op.execute(
        "UPDATE id_card_checks SET status = 'rejected', reason = 'check_replaced', "
        "decided_at = now(), updated_at = now() WHERE status = 'pending'"
    )
    op.execute("UPDATE id_card_checks SET media_asset_id = NULL WHERE media_asset_id IS NOT NULL")
    op.execute("UPDATE users SET human_verified_at = NULL WHERE human_verified_at IS NOT NULL")


def downgrade() -> None:
    op.execute("DELETE FROM notifications WHERE kind = 'profile'")
    op.drop_constraint(
        op.f("ck_notifications_notification_kind"), "notifications", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_notifications_notification_kind"),
        "notifications",
        "kind IN ('match', 'like', 'message', 'invitation', 'moment', 'campus', 'bonus')",
    )
    op.drop_table("face_references")
    op.drop_table("student_records")
    op.drop_column("users", "id_verified_at")
