"""What the conversation looks like from outside the chat: summaries for Matches and
the Duo snapshot, which messages a student may see, and read receipts.

This module doesn't import the Duo service, so the Duo snapshot can use it.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import ColumnElement, and_, exists, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.crypto import DecryptionError, FieldCipher
from app.core.logging import get_logger
from app.db.enums import ReportSubject
from app.db.models import DuoMember, DuoMessage, Match, MessageHide, Report, UserSettings
from app.modules.chat.schemas import ConversationSummary, LastMessage

log = get_logger(__name__)

MESSAGE_PURPOSE = "duo-message"


def encrypt_text(cipher: FieldCipher, match_id: uuid.UUID, text: str) -> bytes:
    return cipher.encrypt(text, purpose=MESSAGE_PURPOSE, owner=str(match_id))


def decrypt_text(cipher: FieldCipher, message: DuoMessage) -> str:
    try:
        return cipher.decrypt(message.body, purpose=MESSAGE_PURPOSE, owner=str(message.match_id))
    except DecryptionError:
        # Never expected (keys are only ever added); never shown as garbage either.
        log.error("message_undecryptable", message_id=str(message.id))
        return ""


def visible_to(viewer_id: uuid.UUID) -> list[ColumnElement[bool]]:
    """Messages a student sees: not removed by a moderator, not reported by
    them, and not one they deleted for themselves.

    A message the sender took back for everyone is still here: it comes through
    with no words and ``deleted`` set, so the other person sees that something
    was removed rather than a conversation that quietly rewrites itself.
    """
    return [
        DuoMessage.removed_at.is_(None),
        ~exists().where(
            Report.reporter_id == viewer_id,
            Report.subject_type == ReportSubject.MESSAGE,
            Report.subject_id == DuoMessage.id,
        ),
        ~exists().where(MessageHide.message_id == DuoMessage.id, MessageHide.user_id == viewer_id),
    ]


async def receipts_on(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> bool:
    """Read receipts pass between two students only if both have them on (D4)."""
    off = await db.scalar(
        select(func.count())
        .select_from(UserSettings)
        .where(UserSettings.user_id.in_([a, b]), UserSettings.read_receipts.is_(False))
    )
    return not off


def _partner(match: Match, viewer_id: uuid.UUID) -> uuid.UUID:
    return match.user_high_id if match.user_low_id == viewer_id else match.user_low_id


async def summaries(
    db: AsyncSession, cipher: FieldCipher, viewer_id: uuid.UUID, matches: Sequence[Match]
) -> dict[uuid.UUID, ConversationSummary]:
    """The conversation summary of each of ``matches``, as ``viewer_id`` sees it."""
    if not matches:
        return {}
    ids = [match.id for match in matches]
    visible = visible_to(viewer_id)

    # Per Duo, back from its newest message to the first one the viewer can see:
    # a row or two each. DISTINCT ON would read every message ever sent in them.
    newest = aliased(
        DuoMessage,
        select(DuoMessage)
        .where(DuoMessage.match_id == Match.id, *visible)
        .order_by(DuoMessage.seq.desc())
        .limit(1)
        .lateral(),
    )
    last_rows = await db.scalars(
        select(newest).select_from(Match).join(newest, true()).where(Match.id.in_(ids))
    )
    last = {message.match_id: message for message in last_rows.all()}

    unread_rows = await db.execute(
        select(DuoMessage.match_id, func.count())
        .join(
            DuoMember,
            and_(DuoMember.match_id == DuoMessage.match_id, DuoMember.user_id == viewer_id),
        )
        .where(
            DuoMessage.match_id.in_(ids),
            DuoMessage.sender_id != viewer_id,
            DuoMessage.seq > DuoMember.last_read_seq,
            *visible,
        )
        .group_by(DuoMessage.match_id)
    )
    unread: dict[uuid.UUID, int] = {row[0]: int(row[1]) for row in unread_rows.all()}

    read_rows = await db.execute(
        select(DuoMember.match_id, DuoMember.last_read_seq).where(
            DuoMember.match_id.in_(ids), DuoMember.user_id != viewer_id
        )
    )
    partner_read: dict[uuid.UUID, int] = {row[0]: int(row[1]) for row in read_rows.all()}

    partners = {match.id: _partner(match, viewer_id) for match in matches}
    off_rows = await db.scalars(
        select(UserSettings.user_id).where(
            UserSettings.user_id.in_([viewer_id, *partners.values()]),
            UserSettings.read_receipts.is_(False),
        )
    )
    off = set(off_rows.all())

    result: dict[uuid.UUID, ConversationSummary] = {}
    for match in matches:
        message = last.get(match.id)
        receipts = viewer_id not in off and partners[match.id] not in off
        result[match.id] = ConversationSummary(
            last_seq=match.message_seq,
            last=LastMessage(
                sender="me" if message.sender_id == viewer_id else "them",
                text=decrypt_text(cipher, message),
                created_at=message.created_at,
            )
            if message
            else None,
            unread=unread.get(match.id, 0),
            partner_read_up_to=partner_read.get(match.id, 0) if receipts else None,
        )
    return result
