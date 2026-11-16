"""Asking to talk to somebody a Campus game was played with.

A match is what opens a conversation, and Discover is how a match happens. A
Campus game is the one other place two people who have not matched actually do
something together, and wanting to carry that on is a real thing to want.

What this must not become is a way to buy your way into somebody's inbox. So:

- only the person you *just played with* can be asked, read from the live game
  rather than from anything the browser says;
- the message is written and paid for by the sender, out of the same allowance
  every other message comes from, and the contact guard applies as it would
  anywhere else;
- it then waits. It is delivered only if the person it is addressed to says
  yes, and saying nothing is a complete answer;
- declining is silent, and a declined row stays so the same person cannot be
  asked again. "They said no" is not something the sender is owed.

Accepting creates the pair's match, so the Duo, the conversation and the rooms
are the machinery a mutual like already opens. There is no second kind of
conversation to keep working.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import FieldCipher
from app.core.errors import conflict, not_found
from app.db.enums import ChatRequestStatus, MatchStatus
from app.db.models import ChatRequest, Match, Profile
from app.modules.chat.service import _within_plan, clean_text
from app.modules.likes import allowances
from app.modules.likes.service import make_match
from app.modules.moderation.policy import can_interact
from app.modules.notifications import service as notifications

#: Bound to the request it belongs to, like every other thing one student
#: writes to another.
BODY_PURPOSE = "chat-request"


@dataclass(frozen=True)
class Asked:
    request: ChatRequest
    partner_name: str


def _not_found() -> Exception:
    return not_found("chat_request_not_found", "That request isn't available.")


async def _already_paired(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> bool:
    low, high = (a, b) if a < b else (b, a)
    found = await db.scalar(
        select(Match.status).where(Match.user_low_id == low, Match.user_high_id == high)
    )
    return found is MatchStatus.ACTIVE


async def ask(
    db: AsyncSession,
    cipher: FieldCipher,
    sender_id: uuid.UUID,
    other_id: uuid.UUID,
    game_id: uuid.UUID,
    raw_text: str,
) -> ChatRequest:
    """Writes the ask. The caller has already proved they played this game."""
    text = clean_text(raw_text)
    if not await can_interact(db, sender_id, other_id):
        raise _not_found()
    if await _already_paired(db, sender_id, other_id):
        raise conflict("already_matched", "You're already matched. Open the chat instead.")
    # Checked before anything is spent, so asking twice costs nothing and says
    # what actually happened. The partial unique index below is still the
    # authority; this is what makes the common case a sentence rather than a
    # rolled-back transaction.
    pending = await db.scalar(
        select(ChatRequest.id).where(
            ChatRequest.from_user_id == sender_id,
            ChatRequest.to_user_id == other_id,
            ChatRequest.status == ChatRequestStatus.PENDING,
        )
    )
    if pending is not None:
        raise conflict("already_asked", "You've already asked them. Give them a moment.")

    # Priced like any other message, and read like one: a first line to a
    # stranger is the last place a phone number should be allowed through.
    await _within_plan(db, sender_id, text)
    await allowances.spend(db, sender_id, "message")

    request = ChatRequest(
        id=uuid.uuid4(),
        from_user_id=sender_id,
        to_user_id=other_id,
        game_id=game_id,
        status=ChatRequestStatus.PENDING,
    )
    request.body = cipher.encrypt(text, purpose=BODY_PURPOSE, owner=str(request.id))
    db.add(request)
    try:
        await db.flush()
    except IntegrityError as exc:
        # The partial unique index: one live ask per direction. Asking again
        # while the first is waiting is pestering, not asking.
        await db.rollback()
        raise conflict("already_asked", "You've already asked them. Give them a moment.") from exc

    name = await db.scalar(select(Profile.name).where(Profile.user_id == sender_id))
    await notifications.chat_requested(db, other_id, request.id, name or "someone")
    await db.commit()
    return request


async def waiting_for(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID
) -> list[tuple[ChatRequest, Profile, str]]:
    """The asks addressed to this student, newest first, with what was written."""
    rows = (
        await db.execute(
            select(ChatRequest, Profile)
            .join(Profile, Profile.user_id == ChatRequest.from_user_id)
            .where(
                ChatRequest.to_user_id == user_id,
                ChatRequest.status == ChatRequestStatus.PENDING,
            )
            .order_by(ChatRequest.created_at.desc())
        )
    ).all()
    out: list[tuple[ChatRequest, Profile, str]] = []
    for request, profile in rows:
        if not await can_interact(db, user_id, request.from_user_id):
            continue  # blocked, suspended or gone since they asked
        text = cipher.decrypt(request.body, purpose=BODY_PURPOSE, owner=str(request.id))
        out.append((request, profile, text))
    return out


async def answer(
    db: AsyncSession,
    cipher: FieldCipher,
    user_id: uuid.UUID,
    request_id: uuid.UUID,
    *,
    accept: bool,
) -> Match | None:
    """Says yes or no. Yes opens the Duo and delivers what they wrote."""
    request = await db.get(ChatRequest, request_id, with_for_update=True)
    if request is None or request.to_user_id != user_id:
        raise _not_found()
    if request.status is not ChatRequestStatus.PENDING:
        raise conflict("chat_request_answered", "That one has already been answered.")

    request.decided_at = datetime.now(UTC)
    if not accept:
        # Silent, and kept: they cannot be asked again, and nobody is told.
        request.status = ChatRequestStatus.DECLINED
        await db.commit()
        return None

    if not await can_interact(db, user_id, request.from_user_id):
        raise _not_found()
    request.status = ChatRequestStatus.ACCEPTED
    match = await make_match(db, request.from_user_id, user_id)
    text = cipher.decrypt(request.body, purpose=BODY_PURPOSE, owner=str(request.id))
    await _deliver(db, cipher, match, request.from_user_id, text)
    name = await db.scalar(select(Profile.name).where(Profile.user_id == user_id))
    await notifications.matched(db, request.from_user_id, match.id, name or "someone")
    await db.commit()
    return match


async def _deliver(
    db: AsyncSession, cipher: FieldCipher, match: Match, sender_id: uuid.UUID, text: str
) -> None:
    """The words they paid for, as the Duo's first message.

    Written straight in rather than back through ``chat.send``: that would
    charge the sender a second time for the message they have already bought.
    """
    from app.db.models import DuoMessage
    from app.modules.chat.summary import encrypt_text

    match.message_seq += 1
    db.add(
        DuoMessage(
            match_id=match.id,
            sender_id=sender_id,
            client_message_id=f"request-{match.id}",
            seq=match.message_seq,
            body=encrypt_text(cipher, match.id, text),
        )
    )
    await db.flush()
