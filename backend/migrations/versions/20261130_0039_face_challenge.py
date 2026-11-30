"""Our own human check: the server picks the moves and judges them itself.

``liveness_sessions`` gains the moves asked for (``challenges``) and the
``face_challenge`` provider. Amazon's session id and confidence go: nothing
reads them now. Rows from Amazon's checks stay as history, with no moves.
Downgrade restores the two columns empty and removes the new provider's rows.

Revision ID: 5c1f0e9a7b23
Revises: 9adff11a9dc6
Create Date: 2026-11-30 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "5c1f0e9a7b23"
down_revision: str | None = "9adff11a9dc6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CONSTRAINT = "ck_liveness_sessions_liveness_provider"
_BEFORE = ("aws_rekognition", "local_dev")
_AFTER = ("face_challenge", "local_dev", "aws_rekognition")


def _provider_check(values: Sequence[str]) -> None:
    op.drop_constraint(op.f(_CONSTRAINT), "liveness_sessions", type_="check")
    listed = ", ".join(repr(value) for value in values)
    op.create_check_constraint(op.f(_CONSTRAINT), "liveness_sessions", f"provider IN ({listed})")


def upgrade() -> None:
    _provider_check(_AFTER)
    op.add_column(
        "liveness_sessions",
        sa.Column(
            "challenges",
            postgresql.ARRAY(sa.String(length=16)),
            server_default="{}",
            nullable=False,
        ),
    )
    op.drop_constraint(
        op.f("uq_liveness_sessions_provider_provider_session_id"), "liveness_sessions", type_="unique"
    )
    op.drop_column("liveness_sessions", "provider_session_id")
    op.drop_column("liveness_sessions", "confidence")


def downgrade() -> None:
    op.execute("DELETE FROM liveness_sessions WHERE provider = 'face_challenge'")
    op.add_column(
        "liveness_sessions",
        sa.Column("confidence", sa.Numeric(precision=5, scale=2), nullable=True),
    )
    op.add_column(
        "liveness_sessions",
        sa.Column("provider_session_id", sa.String(length=128), nullable=True),
    )
    op.execute("UPDATE liveness_sessions SET provider_session_id = id::text")
    op.alter_column("liveness_sessions", "provider_session_id", nullable=False)
    op.create_unique_constraint(
        op.f("uq_liveness_sessions_provider_provider_session_id"),
        "liveness_sessions",
        ["provider", "provider_session_id"],
    )
    op.drop_column("liveness_sessions", "challenges")
    _provider_check(_BEFORE)
