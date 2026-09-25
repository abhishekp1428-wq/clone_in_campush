"""Launch college: MITS Gwalior and its email domain.

Reference data the product can't work without (like the plans in 0001). Fixed
ids keep every environment identical. More colleges are added with
``python -m app.cli colleges …``, not by editing this file.

The domain's mail is Google-hosted (MX → aspmx.l.google.com, checked
2026-09-24), so Google sign-in is allowed for accounts whose ID token carries
``hd=mitsgwl.ac.in``.

Revision ID: 5b0c8e1d2a47
Revises: f342c288268b
Create Date: 2026-09-25 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "5b0c8e1d2a47"
down_revision: str | None = "f342c288268b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LAUNCH_COLLEGE_ID = "0192f5c0-0000-7000-8000-00000000c011"
LAUNCH_DOMAIN_ID = "0192f5c0-0000-7000-8000-00000000d011"


def upgrade() -> None:
    colleges = sa.table(
        "colleges",
        sa.column("id", sa.UUID),
        sa.column("slug", sa.String),
        sa.column("name", sa.String),
        sa.column("city", sa.String),
        sa.column("is_active", sa.Boolean),
    )
    domains = sa.table(
        "college_domains",
        sa.column("id", sa.UUID),
        sa.column("college_id", sa.UUID),
        sa.column("domain", sa.String),
        sa.column("is_active", sa.Boolean),
        sa.column("allow_google_sign_in", sa.Boolean),
    )
    op.bulk_insert(
        colleges,
        [
            {
                "id": LAUNCH_COLLEGE_ID,
                "slug": "mits-gwalior",
                "name": "MITS Gwalior",
                "city": "Gwalior",
                "is_active": True,
            }
        ],
    )
    op.bulk_insert(
        domains,
        [
            {
                "id": LAUNCH_DOMAIN_ID,
                "college_id": LAUNCH_COLLEGE_ID,
                "domain": "mitsgwl.ac.in",
                "is_active": True,
                "allow_google_sign_in": True,
            }
        ],
    )


def downgrade() -> None:
    op.execute(
        sa.text("DELETE FROM college_domains WHERE id = CAST(:id AS uuid)").bindparams(
            id=LAUNCH_DOMAIN_ID
        )
    )
    op.execute(
        sa.text("DELETE FROM colleges WHERE id = CAST(:id AS uuid)").bindparams(
            id=LAUNCH_COLLEGE_ID
        )
    )
