"""Campus Games multiplayer rooms, players, invitations, and stats.

Revision ID: 8e4a9c2f1b05
Revises: 3b9f1c6e2a47
Create Date: 2026-12-06 23:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "8e4a9c2f1b05"
down_revision: str | None = "3b9f1c6e2a47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "campus_game_rooms",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_code", sa.String(length=8), nullable=False),
        sa.Column("college_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("host_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("game_type", sa.String(length=24), nullable=False),
        sa.Column("visibility", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("max_players", sa.SmallInteger(), nullable=False),
        sa.Column("version", sa.BigInteger(), server_default="1", nullable=False),
        sa.Column("winner_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("state_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("settings_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "game_type IN ('ludo', 'chess', 'quiz_battle', 'word_battle')",
            name=op.f("ck_campus_game_rooms_game_type_valid"),
        ),
        sa.CheckConstraint(
            "visibility IN ('private', 'friends', 'campus')",
            name=op.f("ck_campus_game_rooms_visibility_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('waiting', 'playing', 'finished', 'cancelled')",
            name=op.f("ck_campus_game_rooms_status_valid"),
        ),
        sa.CheckConstraint(
            "max_players BETWEEN 2 AND 4",
            name=op.f("ck_campus_game_rooms_max_players_range"),
        ),
        sa.CheckConstraint(
            "version >= 1",
            name=op.f("ck_campus_game_rooms_version_positive"),
        ),
        sa.ForeignKeyConstraint(
            ["college_id"],
            ["colleges.id"],
            name=op.f("fk_campus_game_rooms_college_id_colleges"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["host_user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_rooms_host_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["winner_user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_rooms_winner_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campus_game_rooms")),
        sa.UniqueConstraint("room_code", name=op.f("uq_campus_game_rooms_room_code")),
    )
    op.create_index(
        "ix_campus_game_rooms_college_status_created",
        "campus_game_rooms",
        ["college_id", "status", "created_at"],
    )
    op.create_index(
        "ix_campus_game_rooms_status_updated",
        "campus_game_rooms",
        ["status", "updated_at"],
    )

    op.create_table(
        "campus_game_players",
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("seat", sa.SmallInteger(), nullable=False),
        sa.Column("score", sa.Integer(), server_default="0", nullable=False),
        sa.Column("result", sa.String(length=16), nullable=True),
        sa.Column("connected", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("seat BETWEEN 0 AND 3", name=op.f("ck_campus_game_players_seat_range")),
        sa.CheckConstraint(
            "result IS NULL OR result IN ('win', 'loss', 'draw', 'forfeit')",
            name=op.f("ck_campus_game_players_result_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["campus_game_rooms.id"],
            name=op.f("fk_campus_game_players_room_id_campus_game_rooms"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_players_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("room_id", "user_id", name=op.f("pk_campus_game_players")),
        sa.UniqueConstraint("room_id", "seat", name=op.f("uq_campus_game_players_room_id_seat")),
    )
    op.create_index(
        "ix_campus_game_players_user_joined",
        "campus_game_players",
        ["user_id", "joined_at"],
    )

    op.create_table(
        "campus_game_invites",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("from_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("to_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "from_user_id <> to_user_id",
            name=op.f("ck_campus_game_invites_not_self"),
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')",
            name=op.f("ck_campus_game_invites_status_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["from_user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_invites_from_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["campus_game_rooms.id"],
            name=op.f("fk_campus_game_invites_room_id_campus_game_rooms"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["to_user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_invites_to_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campus_game_invites")),
    )
    op.create_index(
        "ix_campus_game_invites_to_status_expires",
        "campus_game_invites",
        ["to_user_id", "status", "expires_at"],
    )
    op.create_index(
        "ix_campus_game_invites_room_status",
        "campus_game_invites",
        ["room_id", "status"],
    )

    op.create_table(
        "campus_game_stats",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("college_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("games_played", sa.Integer(), server_default="0", nullable=False),
        sa.Column("wins", sa.Integer(), server_default="0", nullable=False),
        sa.Column("losses", sa.Integer(), server_default="0", nullable=False),
        sa.Column("draws", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_points", sa.Integer(), server_default="0", nullable=False),
        sa.Column("current_streak", sa.Integer(), server_default="0", nullable=False),
        sa.Column("best_streak", sa.Integer(), server_default="0", nullable=False),
        sa.Column("ludo_wins", sa.Integer(), server_default="0", nullable=False),
        sa.Column("chess_wins", sa.Integer(), server_default="0", nullable=False),
        sa.Column("quiz_wins", sa.Integer(), server_default="0", nullable=False),
        sa.Column("word_wins", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "achievements_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "games_played >= 0",
            name=op.f("ck_campus_game_stats_games_played_non_negative"),
        ),
        sa.CheckConstraint(
            "wins >= 0",
            name=op.f("ck_campus_game_stats_wins_non_negative"),
        ),
        sa.CheckConstraint(
            "losses >= 0",
            name=op.f("ck_campus_game_stats_losses_non_negative"),
        ),
        sa.CheckConstraint(
            "draws >= 0",
            name=op.f("ck_campus_game_stats_draws_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["college_id"],
            ["colleges.id"],
            name=op.f("fk_campus_game_stats_college_id_colleges"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_campus_game_stats_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_campus_game_stats")),
    )
    op.create_index(
        "ix_campus_game_stats_college_points",
        "campus_game_stats",
        ["college_id", "total_points", "wins"],
    )


def downgrade() -> None:
    op.drop_index("ix_campus_game_stats_college_points", table_name="campus_game_stats")
    op.drop_table("campus_game_stats")
    op.drop_index("ix_campus_game_invites_room_status", table_name="campus_game_invites")
    op.drop_index("ix_campus_game_invites_to_status_expires", table_name="campus_game_invites")
    op.drop_table("campus_game_invites")
    op.drop_index("ix_campus_game_players_user_joined", table_name="campus_game_players")
    op.drop_table("campus_game_players")
    op.drop_index("ix_campus_game_rooms_status_updated", table_name="campus_game_rooms")
    op.drop_index("ix_campus_game_rooms_college_status_created", table_name="campus_game_rooms")
    op.drop_table("campus_game_rooms")
