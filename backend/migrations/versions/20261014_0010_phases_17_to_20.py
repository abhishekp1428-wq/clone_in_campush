"""Phases 17 to 20: Confessions, Notifications, Settings, Payments, and Admin Console.

- Phase 17: confessions, confession_loves; report subject 'confession', report reason 'names_someone'.
- Phase 18: user_settings enhancements, notifications table.
- Phase 19: payment_orders, payment_webhook_events.
- Phase 20: admin_users, admin_sessions.

Revision ID: f7c1d3e8a2b5
Revises: 5b8d1e0c3f27
Create Date: 2026-10-14 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "f7c1d3e8a2b5"
down_revision: str | None = "5b8d1e0c3f27"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _subjects(*values: str) -> None:
    op.drop_constraint(op.f("ck_reports_report_subject"), "reports", type_="check")
    listed = ", ".join(f"'{v}'" for v in values)
    op.create_check_constraint(
        op.f("ck_reports_report_subject"), "reports", f"subject_type IN ({listed})"
    )
    op.drop_constraint(
        op.f("ck_moderation_cases_report_subject"), "moderation_cases", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_moderation_cases_report_subject"), "moderation_cases", f"subject_type IN ({listed})"
    )


def _reasons(*values: str) -> None:
    op.drop_constraint(op.f("ck_reports_report_reason"), "reports", type_="check")
    listed = ", ".join(f"'{v}'" for v in values)
    op.create_check_constraint(
        op.f("ck_reports_report_reason"), "reports", f"reason IN ({listed})"
    )


def upgrade() -> None:
    # 1. Update report subjects and reasons for Phase 17
    _subjects("profile", "duo", "message", "confession")
    _reasons("fake_or_spam", "inappropriate", "harassment", "not_a_student", "other", "names_someone")

    # 2. Phase 17: Confessions & Loves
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
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("loves_count >= 0", name=op.f("ck_confessions_loves_count_non_negative")),
        sa.CheckConstraint("report_count >= 0", name=op.f("ck_confessions_report_count_non_negative")),
        sa.CheckConstraint(
            "length(text) >= 10 AND length(text) <= 280",
            name=op.f("ck_confessions_text_length_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["author_id"], ["users.id"], name=op.f("fk_confessions_author_id_users"), ondelete="CASCADE"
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

    op.create_table(
        "confession_loves",
        sa.Column("confession_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["confession_id"],
            ["confessions.id"],
            name=op.f("fk_confession_loves_confession_id_confessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_confession_loves_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("confession_id", "user_id", name=op.f("pk_confession_loves")),
    )
    op.create_index("ix_confession_loves_user_id", "confession_loves", ["user_id"], unique=False)

    # 3. Phase 18: User Settings enhancements
    op.add_column(
        "user_settings",
        sa.Column("appearance", sa.String(length=20), server_default="system", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("incognito", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("notify_new_matches", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("notify_likes", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("notify_messages", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("notify_invitations", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("notify_moments", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
    )

    # 4. Phase 18: Notifications
    op.create_table(
        "notifications",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "match",
                "like",
                "message",
                "invitation",
                "moment",
                name="notification_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("source_id", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("body", sa.String(length=300), nullable=False),
        sa.Column("collapsed_count", sa.Integer(), server_default="1", nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_notifications_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notifications")),
    )
    op.create_index(
        "ix_notifications_user_id_kind_source",
        "notifications",
        ["user_id", "kind", "source_id"],
        unique=False,
    )
    op.create_index(
        "ix_notifications_user_id_read_at",
        "notifications",
        ["user_id", "read_at", "created_at"],
        unique=False,
    )

    # 5. Phase 19: Payments (Orders & Webhook Events)
    op.create_table(
        "payment_orders",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("plan_id", sa.String(length=32), nullable=False),
        sa.Column(
            "provider",
            sa.Enum("razorpay", name="payment_provider", native_enum=False, create_constraint=True),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "created",
                "authenticated",
                "active",
                "completed",
                "halted",
                "cancelled",
                "failed",
                "refunded",
                name="payment_status",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("razorpay_order_id", sa.String(length=64), nullable=True),
        sa.Column("razorpay_subscription_id", sa.String(length=64), nullable=True),
        sa.Column("razorpay_payment_id", sa.String(length=64), nullable=True),
        sa.Column("idempotency_key", sa.String(length=64), nullable=True),
        sa.Column("current_period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancel_at_period_end", sa.Boolean(), server_default="false", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"], ["plans.id"], name=op.f("fk_payment_orders_plan_id_plans"), ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_payment_orders_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_payment_orders")),
        sa.UniqueConstraint("razorpay_order_id", name=op.f("uq_payment_orders_razorpay_order_id")),
        sa.UniqueConstraint(
            "razorpay_subscription_id", name=op.f("uq_payment_orders_razorpay_subscription_id")
        ),
    )
    op.create_index("ix_payment_orders_razorpay_payment_id", "payment_orders", ["razorpay_payment_id"], unique=False)
    op.create_index("ix_payment_orders_user_id_status", "payment_orders", ["user_id", "status"], unique=False)
    op.create_index(
        "uq_payment_orders_user_id_idempotency_key",
        "payment_orders",
        ["user_id", "idempotency_key"],
        unique=True,
    )

    op.create_table(
        "payment_webhook_events",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("event_id", sa.String(length=100), nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_payment_webhook_events")),
    )
    op.create_index(
        "ix_payment_webhook_events_event_id", "payment_webhook_events", ["event_id"], unique=True
    )

    # 6. Phase 20: Admin Accounts & Sessions
    op.create_table(
        "admin_users",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column(
            "role",
            sa.Enum(
                "moderator",
                "support",
                "admin",
                name="admin_role",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("totp_secret", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_admin_users")),
    )
    op.create_index("ix_admin_users_email", "admin_users", ["email"], unique=True)

    op.create_table(
        "admin_sessions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("admin_id", sa.UUID(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["admin_id"],
            ["admin_users.id"],
            name=op.f("fk_admin_sessions_admin_id_admin_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_admin_sessions")),
    )
    op.create_index("ix_admin_sessions_admin_id", "admin_sessions", ["admin_id"], unique=False)
    op.create_index("ix_admin_sessions_token_hash", "admin_sessions", ["token_hash"], unique=True)


def downgrade() -> None:
    op.drop_table("admin_sessions")
    op.drop_table("admin_users")
    op.drop_table("payment_webhook_events")
    op.drop_table("payment_orders")
    op.drop_table("notifications")
    op.drop_column("user_settings", "version")
    op.drop_column("user_settings", "notify_moments")
    op.drop_column("user_settings", "notify_invitations")
    op.drop_column("user_settings", "notify_messages")
    op.drop_column("user_settings", "notify_likes")
    op.drop_column("user_settings", "notify_new_matches")
    op.drop_column("user_settings", "incognito")
    op.drop_column("user_settings", "appearance")
    op.drop_table("confession_loves")
    op.drop_table("confessions")
    _reasons("fake_or_spam", "inappropriate", "harassment", "not_a_student", "other")
    _subjects("profile", "duo", "message")
