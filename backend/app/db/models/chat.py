"""The conversation inside a Duo (module ``chat``).

A message's text is encrypted by the application (``FieldCipher``, bound to its
Duo) before it is stored; the database never holds it in the clear. Order is the
Duo's ``seq``; a retried send can't create a second message because the client's
id is unique per Duo and sender.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    LargeBinary,
    PrimaryKeyConstraint,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, created_at_column, str_enum, updated_at_column, uuid_pk
from app.db.enums import MessageReactionKind


class DuoMessage(Base):
    __tablename__ = "duo_messages"
    __table_args__ = (
        UniqueConstraint("match_id", "seq"),
        UniqueConstraint("match_id", "sender_id", "client_message_id"),
        CheckConstraint("seq >= 1", name="seq_positive"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    match_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    sender_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    client_message_id: Mapped[str] = mapped_column(String(64), nullable=False)
    seq: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # AES-GCM (purpose "duo-message", owner: the Duo's id).
    body: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    # A moderator took it down: hidden from both members.
    # A moderator took it down; the sender taking it back is `deleted_at`.
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The sender changed the words after sending.
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The sender took it back for everyone. The row stays, so the other person
    # sees that something was removed rather than a conversation that quietly
    # rewrites itself.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class MessageReaction(Base):
    """At most one reaction per person per message."""

    __tablename__ = "message_reactions"
    __table_args__ = (PrimaryKeyConstraint("message_id", "user_id"),)

    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("duo_messages.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reaction: Mapped[MessageReactionKind] = mapped_column(
        str_enum(MessageReactionKind, "message_reaction_kind"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()


class MessageHide(Base):
    """One student's "delete for me": the message stays for the other person."""

    __tablename__ = "message_hides"

    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("duo_messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = created_at_column()
