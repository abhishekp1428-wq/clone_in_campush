"""Duo chat DTOs (MS1 to MS4) and the conversation summary.

Messages are always relative to the student reading them: ``from`` is ``me`` or
``them``, never an account id. ``clientMessageId`` is only on the student's own
messages (it's how a pending message on their device finds its sent copy).
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import AliasChoices, Field

from app.core.schemas import ApiModel
from app.db.enums import MessageReactionKind

ReactionEmoji = Literal["❤️", "😂", "✨", "👍"]
Side = Literal["me", "them"]

EMOJI: dict[MessageReactionKind, ReactionEmoji] = {
    MessageReactionKind.HEART: "❤️",
    MessageReactionKind.LAUGH: "😂",
    MessageReactionKind.SPARKLES: "✨",
    MessageReactionKind.THUMBS_UP: "👍",
}
KIND: dict[str, MessageReactionKind] = {emoji: kind for kind, emoji in EMOJI.items()}

MESSAGE_MAX = 500
CLIENT_ID_PATTERN = r"^[A-Za-z0-9_-]{8,64}$"


class ReactionOut(ApiModel):
    emoji: ReactionEmoji
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )


class MessageOut(ApiModel):
    id: uuid.UUID
    seq: int
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )
    text: str
    created_at: datetime
    reactions: list[ReactionOut]
    client_message_id: str | None
    # The sender changed the words after sending; the app marks it "edited".
    edited_at: datetime | None = None
    # The sender took it back for everyone. ``text`` is empty when so: the row
    # is kept only so the other person sees something was removed.
    deleted: bool = False


class MessagesPage(ApiModel):
    """Messages in ``seq`` order. ``hasOlder``: there are earlier ones (page with
    ``before``). ``partnerReadUpTo``: how far the other member has read, only when
    both have read receipts on (decision D4); otherwise null."""

    items: list[MessageOut]
    has_older: bool
    partner_read_up_to: int | None
    # How far the other member's device has the conversation (the second tick),
    # and when they last read, for "Seen 1m ago". Both null when read receipts
    # are off for either of them (D4).
    partner_delivered_up_to: int | None = None
    partner_read_at: datetime | None = None


class MessageCreate(ApiModel):
    client_message_id: str = Field(pattern=CLIENT_ID_PATTERN)
    text: str = Field(max_length=4 * MESSAGE_MAX)


class MessageEdit(ApiModel):
    """New words for a message the student sent."""

    text: str = Field(max_length=4 * MESSAGE_MAX)


class DeliveredUpTo(ApiModel):
    """How far this device has received, for the second tick."""

    up_to_seq: int = Field(ge=0)


class ReactionSet(ApiModel):
    emoji: ReactionEmoji | None


class ReadUpTo(ApiModel):
    up_to_seq: int = Field(ge=0)


class LastMessage(ApiModel):
    sender: Side = Field(
        validation_alias=AliasChoices("sender", "from"),
        serialization_alias="from",
    )
    text: str
    created_at: datetime


class ConversationSummary(ApiModel):
    """A Duo's conversation at a glance (Matches, the Duo home). ``lastSeq`` 0: no
    messages yet. ``unread``: messages from the other member after the student's
    read point."""

    last_seq: int
    last: LastMessage | None
    unread: int
    partner_read_up_to: int | None

    @classmethod
    def empty(cls) -> ConversationSummary:
        return cls(last_seq=0, last=None, unread=0, partner_read_up_to=None)


class ChatRequestCreate(ApiModel):
    """Asking the person you just played with if you can talk."""

    game_id: uuid.UUID
    text: str = Field(max_length=4 * MESSAGE_MAX)


class ChatRequestPersonOut(ApiModel):
    public_id: uuid.UUID
    name: str
    photo_url: str | None = None


class ChatRequestOut(ApiModel):
    """One ask, as the person it is addressed to sees it.

    The sender never gets a list of their own: a declined ask is silent, and a
    screen that showed "waiting" would make being turned down legible.
    """

    id: uuid.UUID
    from_person: ChatRequestPersonOut
    text: str
    created_at: datetime


class ChatRequestsOut(ApiModel):
    items: list[ChatRequestOut]


class ChatRequestAnswer(ApiModel):
    accept: bool


class ChatRequestAnswered(ApiModel):
    #: The Duo that just opened, when it was a yes.
    duo_id: uuid.UUID | None = None
