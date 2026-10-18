"""Records the last TOTP step an admin signed in with.

Admin sign-in now verifies the code against the account's enrolled secret
(``app.modules.admin.totp``) instead of only checking that six digits were
sent. Remembering the step the code belonged to stops an observed code being
replayed for the rest of its 30-second window.

Null means the account has not signed in since the check was introduced, so
any valid code in the current window is accepted the first time.

Revision ID: c7a2e5b84f03
Revises: b4d9f0a71c62
Create Date: 2026-10-17 00:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c7a2e5b84f03"
down_revision: str | None = "b4d9f0a71c62"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("admin_users", sa.Column("totp_last_step", sa.BigInteger(), nullable=True))


def downgrade() -> None:
    op.drop_column("admin_users", "totp_last_step")
