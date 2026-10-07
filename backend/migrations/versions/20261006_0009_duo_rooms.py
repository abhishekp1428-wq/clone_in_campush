"""Duo rooms shared through the server (Phase 15).

- ``duo_invitations``: to a room (optionally an activity), at most one pending
  per Duo and room; they expire after 24 hours (the housekeeping job).
- ``duo_queue_items``: the Duo's music queue, each track once, in order.
- ``duo_track_reactions`` and ``duo_scene_reactions``: one per member per track
  or film; both reacting keeps a moment.
- ``duo_media_states``: what the music and the film are doing, stamped and
  versioned by the server.

Revision ID: 5b8d1e0c3f27
Revises: a4e7c2d9f610
Create Date: 2026-10-06 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "5b8d1e0c3f27"
down_revision: str | None = "a4e7c2d9f610"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "duo_invitations",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("from_user_id", sa.UUID(), nullable=False),
        sa.Column(
            "room",
            sa.Enum(
                "music",
                "movie",
                "games",
                "questions",
                "hangout",
                "campus",
                name="duo_room",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            "activity",
            sa.Enum(
                "this_or_that",
                "would_you_rather",
                "two_truths",
                "guess_me",
                "our_questions",
                "first_hangout",
                "campus_bingo",
                "campus_memory",
                "song_swap",
                "movie_pick",
                name="invitation_activity_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=True,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "pending",
                "accepted",
                "declined",
                "expired",
                name="invitation_status",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["from_user_id"],
            ["users.id"],
            name=op.f("fk_duo_invitations_from_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_invitations_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duo_invitations")),
    )
    op.create_index(
        "ix_duo_invitations_match_id_created_at",
        "duo_invitations",
        ["match_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_duo_invitations_pending_expiry",
        "duo_invitations",
        ["expires_at"],
        unique=False,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "uq_duo_invitations_pending_room",
        "duo_invitations",
        ["match_id", "room"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_table(
        "duo_queue_items",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("track_id", sa.String(length=80), nullable=False),
        sa.Column("added_by_id", sa.UUID(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("position >= 1", name=op.f("ck_duo_queue_items_position_positive")),
        sa.ForeignKeyConstraint(
            ["added_by_id"],
            ["users.id"],
            name=op.f("fk_duo_queue_items_added_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_queue_items_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duo_queue_items")),
        sa.UniqueConstraint(
            "match_id", "position", name=op.f("uq_duo_queue_items_match_id_position")
        ),
        sa.UniqueConstraint(
            "match_id", "track_id", name=op.f("uq_duo_queue_items_match_id_track_id")
        ),
    )
    op.create_table(
        "duo_scene_reactions",
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("movie_id", sa.String(length=80), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "reaction",
            sa.Enum(
                "good",
                "unexpected",
                "talk",
                name="scene_reaction_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_scene_reactions_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_duo_scene_reactions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "match_id", "movie_id", "user_id", name=op.f("pk_duo_scene_reactions")
        ),
    )
    op.create_table(
        "duo_track_reactions",
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column("track_id", sa.String(length=80), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column(
            "reaction",
            sa.Enum(
                "heart",
                "sparkles",
                "laugh",
                "fire",
                name="track_reaction_kind",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_track_reactions_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_duo_track_reactions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "match_id", "track_id", "user_id", name=op.f("pk_duo_track_reactions")
        ),
    )
    op.create_table(
        "duo_media_states",
        sa.Column("match_id", sa.UUID(), nullable=False),
        sa.Column(
            "media",
            sa.Enum("music", "movie", name="media_kind", native_enum=False, create_constraint=True),
            nullable=False,
        ),
        sa.Column("queue_item_id", sa.UUID(), nullable=True),
        sa.Column("movie_id", sa.String(length=80), nullable=True),
        sa.Column("playing", sa.Boolean(), nullable=False),
        sa.Column("position_ms", sa.BigInteger(), nullable=False),
        sa.Column("effective_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.BigInteger(), server_default="1", nullable=False),
        sa.Column("updated_by_id", sa.UUID(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "position_ms >= 0", name=op.f("ck_duo_media_states_position_non_negative")
        ),
        sa.CheckConstraint("version >= 1", name=op.f("ck_duo_media_states_version_positive")),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_duo_media_states_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["queue_item_id"],
            ["duo_queue_items.id"],
            name=op.f("fk_duo_media_states_queue_item_id_duo_queue_items"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by_id"],
            ["users.id"],
            name=op.f("fk_duo_media_states_updated_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("match_id", "media", name=op.f("pk_duo_media_states")),
    )


def downgrade() -> None:
    op.drop_table("duo_media_states")
    op.drop_table("duo_track_reactions")
    op.drop_table("duo_scene_reactions")
    op.drop_table("duo_queue_items")
    op.drop_index(
        "uq_duo_invitations_pending_room",
        table_name="duo_invitations",
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.drop_index(
        "ix_duo_invitations_pending_expiry",
        table_name="duo_invitations",
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.drop_index("ix_duo_invitations_match_id_created_at", table_name="duo_invitations")
    op.drop_table("duo_invitations")
