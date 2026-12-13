"""``profiles.has_ready_photo``: Discover's "has a photo to show", kept on the profile.

Discover joined every profile photo on campus to every media asset to answer it
on each page and each count (about 50 ms of a 100 to 180 ms query on a
20,000-student test campus). A partial index on ready assets saved 5%; reading a
column on the profile saves the rest. ``media.service.set_profile_photos`` keeps
it, the one place a profile's photos change (it attaches only processed photos),
and onboarding sets it, because photos are attached before the profile exists.

Adding the column with a constant default rewrites nothing; the backfill touches
only profiles that have a photo.

Revision ID: 2a7c5e9d1f30
Revises: 6d2f8b0c4e17
Create Date: 2026-12-12 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "2a7c5e9d1f30"
down_revision: str | None = "6d2f8b0c4e17"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("has_ready_photo", sa.Boolean(), server_default="false", nullable=False),
    )
    op.execute(
        """
        UPDATE profiles SET has_ready_photo = true
        WHERE EXISTS (
            SELECT 1 FROM profile_photos
            JOIN media_assets ON media_assets.id = profile_photos.media_asset_id
            WHERE profile_photos.user_id = profiles.user_id AND media_assets.status = 'ready'
        )
        """
    )


def downgrade() -> None:
    op.drop_column("profiles", "has_ready_photo")
