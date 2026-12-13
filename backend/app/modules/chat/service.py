"""The conversation inside a Duo (MS1 to MS4).

- **Sending** takes the Duo's row lock, so the Duo's ``seq`` goes up by one per
  message and two messages sent at once get distinct, ordered numbers. The
  client names each message (``clientMessageId``): sending again with the same
  id returns the first message (a retry after a lost response never duplicates);
  the same id with different text is refused.
- **Text** is 1 to 500 characters after trimming (Unicode NFC), without control
  characters other than line breaks, and is encrypted before it is stored.
- **Reading** moves a member's read point forward only. The other member is
  told (``message.read``) only when both have read receipts on (decision D4).
- **Reactions**: at most one per person per message; ``null`` takes it back.

Every call is for the Duo's two members while it's open and they can interact
(``duos.service.member_duo``: 404 for anyone else, 410 once ended). A message
someone reported, or that a moderator removed, isn't shown to them (reported:
to the reporter; removed: to both).
"""

from __future__ import annotations

import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import FieldCipher
from app.core.errors import AppError, conflict, forbidden, gone, not_found, unprocessable
from app.core.rate_limit import Limit
from app.core.text import strip_invisible
from app.db.models import DuoMember, DuoMessage, Match, MessageHide, MessageReaction, Plan
from app.infra.outbox import emit
from app.modules.chat.contact import refuse_contact_details
from app.modules.chat.schemas import (
    EMOJI,
    KIND,
    MESSAGE_MAX,
    MessageCreate,
    MessageOut,
    MessagesPage,
    ReactionEmoji,
    ReactionOut,
)
from app.modules.chat.summary import decrypt_text, encrypt_text, receipts_on, visible_to
from app.modules.duos.lifecycle import partner_of
from app.modules.duos.service import member_duo
from app.modules.likes import allowances
from app.modules.likes.service import effective_plan

MESSAGE_SENT = "message.sent"
MESSAGE_REACTION = "message.reaction"
MESSAGE_READ = "message.read"
MESSAGE_CHANGED = "message.changed"
MESSAGE_DELIVERED = "message.delivered"

SEND_LIMIT = Limit("chat-send", max_hits=30, window_seconds=60)
REACT_LIMIT = Limit("chat-react", max_hits=60, window_seconds=60)
READ_LIMIT = Limit("chat-read", max_hits=240, window_seconds=60)
PAGE_DEFAULT = 50
PAGE_MAX = 100
_LINE_BREAKS = frozenset("\n")


def clean_text(raw: str) -> str:
    # Invisible and direction-changing characters go first (SEC-023): a
    # message that is only those is empty, and the contact guard reads the
    # text as it will be shown.
    text = strip_invisible(unicodedata.normalize("NFC", raw)).strip()
    if not text:
        raise unprocessable("message_empty", "Write something first.", fields={"text": "empty"})
    if len(text) > MESSAGE_MAX:
        raise unprocessable(
            "message_too_long",
            f"Keep it under {MESSAGE_MAX} characters.",
            fields={"text": "too_long"},
        )
    if any(unicodedata.category(c) == "Cc" and c not in _LINE_BREAKS for c in text):
        raise unprocessable(
            "message_invalid", "That message has characters it can't.", fields={"text": "invalid"}
        )
    return text


def message_not_found() -> AppError:
    return not_found("message_not_found", "That message isn't available.")


async def _reactions(
    db: AsyncSession, viewer_id: uuid.UUID, message_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[ReactionOut]]:
    found: dict[uuid.UUID, list[ReactionOut]] = {message_id: [] for message_id in message_ids}
    if not message_ids:
        return found
    rows = await db.scalars(
        select(MessageReaction)
        .where(MessageReaction.message_id.in_(message_ids))
        .order_by(MessageReaction.created_at)
    )
    for reaction in rows.all():
        found[reaction.message_id].append(
            ReactionOut(
                emoji=EMOJI[reaction.reaction],
                sender="me" if reaction.user_id == viewer_id else "them",
            )
        )
    return found


def message_out(
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    message: DuoMessage,
    reactions: list[ReactionOut] | None = None,
) -> MessageOut:
    mine = message.sender_id == viewer_id
    deleted = message.deleted_at is not None
    return MessageOut(
        id=message.id,
        seq=message.seq,
        sender="me" if mine else "them",
        # Words the sender took back are not sent to anyone, including them.
        text="" if deleted else decrypt_text(cipher, message),
        created_at=message.created_at,
        reactions=[] if deleted else (reactions or []),
        client_message_id=message.client_message_id if mine else None,
        edited_at=message.edited_at,
        deleted=deleted,
    )


# --- sending ---------------------------------------------------------------------------------


async def _within_plan(db: AsyncSession, viewer_id: uuid.UUID, text: str) -> None:
    """Refuses what the sender's plan does not allow them to write."""
    _held_to(await effective_plan(db, viewer_id, datetime.now(UTC)), text)


def _held_to(plan: Plan, text: str) -> None:
    """Refuses what ``plan`` does not allow its student to write.

    Only plans that set ``message_char_limit`` are held to any of this, which
    today means Free. Somebody who has paid for the conversation is not read:
    they bought it, and deciding whether they may write "insta" to their own
    match is both hostile and beside the point.
    """
    if plan.message_char_limit is None:
        return
    if len(text) > plan.message_char_limit:
        raise unprocessable(
            "message_too_long_for_plan",
            f"Free messages are up to {plan.message_char_limit} characters.",
            fields={"text": "too_long"},
            detail="Crush gives you the whole conversation.",
        )
    refuse_contact_details(text, "message")


async def send(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    body: MessageCreate,
) -> tuple[MessageOut, bool]:
    """The message, and whether it was created now (False: a retry)."""
    text = clean_text(body.text)
    match, _partner = await member_duo(db, viewer_id, duo_id, lock=True)
    existing = await db.scalar(
        select(DuoMessage).where(
            DuoMessage.match_id == match.id,
            DuoMessage.sender_id == viewer_id,
            DuoMessage.client_message_id == body.client_message_id,
        )
    )
    if existing is not None:
        if decrypt_text(cipher, existing) != text:
            raise unprocessable(
                "client_message_id_reused",
                "That message id was already used for another message.",
            )
        reactions = await _reactions(db, viewer_id, [existing.id])
        await db.commit()
        return message_out(cipher, viewer_id, existing, reactions[existing.id]), False
    # What the plan allows this message to be, before it is spent. Free's one
    # message is short, and carries no contact details, or it is not an opener
    # but a single free delivery of a phone number.
    await _within_plan(db, viewer_id, text)
    await allowances.spend(db, viewer_id, "message")
    match.message_seq += 1
    message = DuoMessage(
        match_id=match.id,
        sender_id=viewer_id,
        client_message_id=body.client_message_id,
        seq=match.message_seq,
        body=encrypt_text(cipher, match.id, text),
    )
    db.add(message)
    await db.flush()
    # Ids only: the realtime gateway reads the message itself (text never sits in the outbox).
    emit(
        db,
        MESSAGE_SENT,
        {
            "duoId": str(match.id),
            "messageId": str(message.id),
            "seq": message.seq,
            "senderId": str(viewer_id),
        },
    )
    await db.commit()
    await db.refresh(message)
    return message_out(cipher, viewer_id, message), True


# --- reading ---------------------------------------------------------------------------------


async def page(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    *,
    before: int | None,
    after: int | None,
    limit: int,
) -> MessagesPage:
    """The newest messages (or those before ``before``, or after ``after``), in order."""
    match, partner = await member_duo(db, viewer_id, duo_id)
    query = select(DuoMessage).where(DuoMessage.match_id == match.id, *visible_to(viewer_id))
    if after is not None:
        rows = list(
            (
                await db.scalars(
                    query.where(DuoMessage.seq > after).order_by(DuoMessage.seq).limit(limit)
                )
            ).all()
        )
        has_older = False
    else:
        if before is not None:
            query = query.where(DuoMessage.seq < before)
        newest_first = list(
            (await db.scalars(query.order_by(DuoMessage.seq.desc()).limit(limit + 1))).all()
        )
        has_older = len(newest_first) > limit
        rows = list(reversed(newest_first[:limit]))
    reactions = await _reactions(db, viewer_id, [row.id for row in rows])
    partner_member = await db.get(DuoMember, (match.id, partner))
    receipts = await receipts_on(db, viewer_id, partner)
    partner_read = (partner_member.last_read_seq if partner_member else 0) if receipts else None
    partner_read_at = (
        (partner_member.last_read_at if partner_member else None) if receipts else None
    )
    # Delivery is not reading: the second tick says the message reached their
    # device, which the read-receipts setting has no business hiding.
    partner_delivered = partner_member.delivered_up_to_seq if partner_member else 0
    return MessagesPage(
        items=[message_out(cipher, viewer_id, row, reactions[row.id]) for row in rows],
        has_older=has_older,
        partner_read_up_to=partner_read,
        partner_delivered_up_to=partner_delivered,
        partner_read_at=partner_read_at,
    )


async def mark_read(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, up_to_seq: int
) -> int:
    """Moves the student's read point forward (never back). Returns where it is."""
    match, partner = await member_duo(db, viewer_id, duo_id)
    target = min(up_to_seq, match.message_seq)
    moved = (
        await db.execute(
            update(DuoMember)
            .where(
                DuoMember.match_id == match.id,
                DuoMember.user_id == viewer_id,
                DuoMember.last_read_seq < target,
            )
            .values(last_read_seq=target, last_read_at=datetime.now(UTC))
            .returning(DuoMember.last_read_seq)
        )
    ).first()
    if moved is not None and await receipts_on(db, viewer_id, partner):
        emit(
            db,
            MESSAGE_READ,
            {"duoId": str(match.id), "readerId": str(viewer_id), "upToSeq": target},
        )
    await db.commit()
    if moved is not None:
        return target
    member = await db.get(DuoMember, (match.id, viewer_id))
    return member.last_read_seq if member else 0


async def _own_message(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, message_id: uuid.UUID
) -> tuple[Match, DuoMessage]:
    """A message the student sent, in a Duo they are in. Theirs to change."""
    match, _partner = await member_duo(db, viewer_id, duo_id, lock=True)
    message = await db.scalar(
        select(DuoMessage).where(
            DuoMessage.id == message_id,
            DuoMessage.match_id == match.id,
            DuoMessage.removed_at.is_(None),
        )
    )
    if message is None:
        raise not_found("message_not_found", "That message isn't available.")
    if message.sender_id != viewer_id:
        raise forbidden("not_your_message", "You can only change what you sent.")
    if message.deleted_at is not None:
        raise gone("message_deleted", "That message was deleted.")
    return match, message


async def edit(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    text: str,
) -> MessageOut:
    """New words for a message the student sent. Editing costs no allowance:
    the message was already paid for when it was sent. The plan holds the new
    words as it held the first ones, or "hi" could be edited into a phone number;
    on Free it can be changed only until the other member has seen it."""
    cleaned = clean_text(text)
    if not cleaned:
        raise unprocessable("message_empty", "Say something, or delete it instead.")
    match, message = await _own_message(db, viewer_id, duo_id, message_id)
    plan = await effective_plan(db, viewer_id, datetime.now(UTC))
    if plan.message_char_limit is not None:
        # On Free, only until it's seen: each version is checked, but edited again and
        # again one message would carry a number a piece at a time. "Seen" is what the
        # sender can already tell: the read where both have receipts on, otherwise the
        # delivery (the second tick). A read the receipts hide must not show here.
        partner = partner_of(match, viewer_id)
        receipts = await receipts_on(db, viewer_id, partner)
        reached = await db.scalar(
            select(DuoMember.last_read_seq if receipts else DuoMember.delivered_up_to_seq).where(
                DuoMember.match_id == match.id, DuoMember.user_id == partner
            )
        )
        if (reached or 0) >= message.seq:
            raise conflict(
                "message_edit_closed",
                f"It's been {'seen' if receipts else 'delivered'}, so it can't be changed now.",
            )
    _held_to(plan, cleaned)
    message.body = encrypt_text(cipher, match.id, cleaned)
    message.edited_at = datetime.now(UTC)
    emit(db, MESSAGE_CHANGED, {"duoId": str(match.id), "messageId": str(message.id)})
    await db.commit()
    reactions = await _reactions(db, viewer_id, [message.id])
    return message_out(cipher, viewer_id, message, reactions[message.id])


async def delete_for_everyone(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
) -> MessageOut:
    """Takes the words back from both sides. The row stays so the other person
    sees that something was removed, rather than a conversation that quietly
    rewrites itself."""
    match, message = await _own_message(db, viewer_id, duo_id, message_id)
    message.deleted_at = datetime.now(UTC)
    emit(db, MESSAGE_CHANGED, {"duoId": str(match.id), "messageId": str(message.id)})
    await db.commit()
    return message_out(cipher, viewer_id, message)


async def hide_for_me(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, message_id: uuid.UUID
) -> None:
    """ "Delete for me": gone for this student, untouched for the other. Either
    person may hide any message in their own Duo, including one they received."""
    match, _partner = await member_duo(db, viewer_id, duo_id)
    message = await db.scalar(
        select(DuoMessage).where(DuoMessage.id == message_id, DuoMessage.match_id == match.id)
    )
    if message is None:
        raise not_found("message_not_found", "That message isn't available.")
    await db.execute(
        insert(MessageHide)
        .values(message_id=message.id, user_id=viewer_id)
        .on_conflict_do_nothing()
    )
    await db.commit()


async def mark_delivered(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, up_to_seq: int
) -> int:
    """This device has the conversation up to ``up_to_seq``: the second tick for
    the other person. Only moves forward, and never needs their permission —
    delivery is not reading, so the read-receipts setting does not gate it."""
    match, _partner = await member_duo(db, viewer_id, duo_id)
    target = min(up_to_seq, match.message_seq)
    moved = (
        await db.execute(
            update(DuoMember)
            .where(
                DuoMember.match_id == match.id,
                DuoMember.user_id == viewer_id,
                DuoMember.delivered_up_to_seq < target,
            )
            .values(delivered_up_to_seq=target)
            .returning(DuoMember.delivered_up_to_seq)
        )
    ).first()
    if moved is not None:
        emit(
            db,
            MESSAGE_DELIVERED,
            {"duoId": str(match.id), "toUserId": str(viewer_id), "upToSeq": target},
        )
    await db.commit()
    if moved is not None:
        return target
    member = await db.get(DuoMember, (match.id, viewer_id))
    return member.delivered_up_to_seq if member else 0


async def react(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    emoji: ReactionEmoji | None,
) -> MessageOut:
    match, _partner = await member_duo(db, viewer_id, duo_id)
    message = await db.scalar(
        select(DuoMessage).where(
            DuoMessage.id == message_id,
            DuoMessage.match_id == match.id,
            *visible_to(viewer_id),
        )
    )
    if message is None:
        raise message_not_found()
    reaction: dict[str, Any] = {"message_id": message.id, "user_id": viewer_id}
    if emoji is None:
        await db.execute(
            delete(MessageReaction).where(
                MessageReaction.message_id == message.id, MessageReaction.user_id == viewer_id
            )
        )
    else:
        await db.execute(
            insert(MessageReaction)
            .values(**reaction, reaction=KIND[emoji])
            .on_conflict_do_update(
                index_elements=[MessageReaction.message_id, MessageReaction.user_id],
                set_={"reaction": KIND[emoji]},
            )
        )
    emit(
        db,
        MESSAGE_REACTION,
        {
            "duoId": str(match.id),
            "messageId": str(message.id),
            "userId": str(viewer_id),
            "reaction": KIND[emoji].value if emoji else None,
        },
    )
    await db.commit()
    reactions = await _reactions(db, viewer_id, [message.id])
    return message_out(cipher, viewer_id, message, reactions[message.id])
