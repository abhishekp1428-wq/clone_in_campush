"""Moderation decisions: on a case, on an account, or on one piece of content.

Every decision is an append-only ``moderation_actions`` row naming who made it
and why, plus an audit entry, in the same transaction as its effect:

- **dismiss**: closes the case; nothing happens to anyone. A Campus post that
  reports hid comes back, since a moderator has looked and found it fine.
- **warn**: recorded, and delivered to the student in the app (the
  ``moderation.warned`` event; notifications arrive in Phase 18).
- **remove content**: ``photo:<asset id>`` takes one photo off the reported
  student's profile and deletes it; ``message:<message id>`` takes one of their
  messages out of the Duo for both; ``post:<post id>`` takes one of their
  Campus posts off the feed. A case about a message or a post already names
  what to remove; a case about a profile or a Duo needs it named.
- **suspend**: the student is signed out everywhere and disappears for
  everyone (Discover, matches, Duos) until restored.
- **ban**: as suspend, and permanently: their Duos end for both.
- **restore**: lifts a suspension or ban. Duos a ban ended stay ended.

Acting on a case closes it (its reports become actioned or dismissed). Both the
operator CLI (``python -m app.cli moderation``) and the console (Phase 20) act
through this module, so a decision has the same effect whoever makes it: the
console's operators are ``Operator.admin_id``, the CLI's are named by label.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.db.enums import (
    CaseStatus,
    MatchEndReason,
    ModerationActionKind,
    ReportStatus,
    ReportSubject,
    UserStatus,
)
from app.db.models import (
    CampusPost,
    DuoMessage,
    DuoName,
    Match,
    MediaAsset,
    ModerationAction,
    ModerationCase,
    Report,
    User,
    UserSession,
)
from app.infra.outbox import emit
from app.infra.storage import ObjectStorage
from app.modules.duos import lifecycle
from app.modules.media.service import delete_asset, purge
from app.modules.profiles.service import refresh_completeness

ACCOUNT_RESTRICTED = "account.restricted"
MESSAGE_REMOVED = "message.removed"
MODERATION_WARNED = "moderation.warned"
REASON_MAX = 500
LABEL_MAX = 100
CASE_ACTIONS = (
    ModerationActionKind.DISMISS,
    ModerationActionKind.WARN,
    ModerationActionKind.REMOVE_CONTENT,
    ModerationActionKind.SUSPEND,
    ModerationActionKind.BAN,
)
ACCOUNT_ACTIONS = (
    ModerationActionKind.SUSPEND,
    ModerationActionKind.BAN,
    ModerationActionKind.RESTORE,
)
ContentKind = Literal["photo", "message", "post", "duo_name"]
CONTENT_KINDS: tuple[ContentKind, ...] = ("photo", "message", "post", "duo_name")
_CONTENT_HINT = (
    "say what to remove: --content photo:<photo id>, message:<message id>, post:<post id>"
    " or duo_name:<duo id>"
)


class ModerationError(Exception):
    """A request the operator should correct (unknown case, missing reason…).

    ``code`` and ``status`` are what the console answers with; the CLI prints
    the message alone.
    """

    def __init__(self, message: str, *, code: str = "moderation_refused", status: int = 422):
        super().__init__(message)
        self.code = code
        self.status = status


def _not_found(message: str, code: str) -> ModerationError:
    return ModerationError(message, code=code, status=404)


@dataclass(frozen=True)
class Operator:
    """Who decided: a console admin (``admin_id``), or a named CLI operator.

    ``user_id`` is kept for an operator who is also a student account; the
    console's admins live in ``admin_users`` and are never one.
    """

    label: str
    user_id: uuid.UUID | None = None
    admin_id: uuid.UUID | None = None


@dataclass(frozen=True)
class Decision:
    action_id: uuid.UUID
    summary: str


def _reason(reason: str) -> str:
    cleaned = " ".join(reason.split())
    if len(cleaned) < 3:
        raise ModerationError("give a reason (it is kept with the decision)")
    if len(cleaned) > REASON_MAX:
        raise ModerationError(f"keep the reason under {REASON_MAX} characters")
    return cleaned


def _operator(operator: Operator) -> Operator:
    label = operator.label.strip()
    if not label:
        raise ModerationError("say who is acting (--operator)")
    return Operator(label=label[:LABEL_MAX], user_id=operator.user_id, admin_id=operator.admin_id)


async def _record(
    db: AsyncSession,
    action: ModerationActionKind,
    *,
    operator: Operator,
    reason: str,
    target_user_id: uuid.UUID | None,
    case_id: uuid.UUID | None = None,
    content_ref: str | None = None,
) -> uuid.UUID:
    row = ModerationAction(
        case_id=case_id,
        target_user_id=target_user_id,
        action=action,
        reason=reason,
        content_ref=content_ref,
        actor_user_id=operator.user_id,
        actor_admin_id=operator.admin_id,
        actor_label=operator.label,
    )
    db.add(row)
    await db.flush()
    record_audit(
        db,
        f"moderation.{action.value}",
        actor_user_id=operator.user_id,
        actor_admin_id=operator.admin_id,
        target_type="user",
        target_id=target_user_id,
        # The operator and what the decision touched; the reason stays in moderation_actions.
        details={
            "operator": operator.label,
            **({"case": str(case_id)} if case_id else {}),
            **({"content": content_ref} if content_ref else {}),
        },
    )
    return row.id


# --- accounts --------------------------------------------------------------------------------


async def _locked_user(db: AsyncSession, user_id: uuid.UUID) -> User:
    user = await db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise _not_found("no such account", "user_not_found")
    return user


async def _sign_out_everywhere(db: AsyncSession, user_id: uuid.UUID) -> int:
    revoked = await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
        .returning(UserSession.id)
    )
    return len(revoked.all())


async def _restrict(db: AsyncSession, user: User, status: UserStatus) -> str:
    if user.status is UserStatus.DELETED and user.deleted_at is None:
        raise ModerationError("that account was deleted", code="account_deleted", status=409)
    # A deleted account held for its 30 days can still be suspended or banned,
    # so signing back in doesn't wipe the slate. It is erased on time either way.
    user.status = status
    sessions = await _sign_out_everywhere(db, user.id)
    ended = 0
    if status is UserStatus.BANNED:
        ended = await lifecycle.end_all_of(db, user.id, MatchEndReason.BANNED)
    # Open sockets close at once, and every Duo partner's app hears it.
    emit(db, ACCOUNT_RESTRICTED, {"userId": str(user.id), "status": status.value})
    return f"{user.email}: {status.value}, {sessions} session(s) ended, {ended} Duo(s) ended"


async def _restore(db: AsyncSession, user: User) -> str:
    if user.status not in (UserStatus.SUSPENDED, UserStatus.BANNED):
        raise ModerationError(
            f"{user.email} isn't suspended or banned", code="account_not_restricted", status=409
        )
    if user.deleted_at is not None:
        # They had deleted the account before it was restricted: it goes back
        # to waiting out its 30 days, not to being visible.
        user.status = UserStatus.DELETED
        return f"{user.email}: no longer restricted, still deleted (they can sign in to restore it)"
    user.status = UserStatus.ACTIVE
    return f"{user.email}: active again (they sign in afresh)"


async def act_on_user(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    action: ModerationActionKind,
    reason: str,
    operator: Operator,
) -> Decision:
    """Suspend, ban or restore an account outside any case."""
    if action not in ACCOUNT_ACTIONS:
        raise ModerationError("an account can be suspended, banned or restored")
    reason, operator = _reason(reason), _operator(operator)
    user = await _locked_user(db, user_id)
    if action is ModerationActionKind.RESTORE:
        summary = await _restore(db, user)
    else:
        summary = await _restrict(
            db,
            user,
            UserStatus.BANNED if action is ModerationActionKind.BAN else UserStatus.SUSPENDED,
        )
    action_id = await _record(db, action, operator=operator, reason=reason, target_user_id=user.id)
    await db.commit()
    return Decision(action_id=action_id, summary=summary)


async def act_on_account(
    db: AsyncSession,
    *,
    email: str,
    action: ModerationActionKind,
    reason: str,
    operator: Operator,
) -> Decision:
    """``act_on_user`` for an operator who knows the student by address (the CLI)."""
    if action not in ACCOUNT_ACTIONS:
        raise ModerationError("an account can be suspended, banned or restored")
    # A missing reason is the mistake to report first, before the address is looked up.
    _reason(reason)
    _operator(operator)
    user_id = await db.scalar(select(User.id).where(User.email == email.strip().lower()))
    if user_id is None:
        raise _not_found(f"no account for {email}", "user_not_found")
    return await act_on_user(db, user_id=user_id, action=action, reason=reason, operator=operator)


# --- content ---------------------------------------------------------------------------------


def _parse_content_ref(content_ref: str | None) -> tuple[ContentKind, uuid.UUID]:
    kind, _, value = (content_ref or "").partition(":")
    if kind not in CONTENT_KINDS:
        raise ModerationError(_CONTENT_HINT)
    try:
        content_id = uuid.UUID(value)
    except ValueError as exc:
        raise ModerationError(_CONTENT_HINT) from exc
    return kind, content_id


def _case_content(case: ModerationCase, content_ref: str | None) -> tuple[ContentKind, uuid.UUID]:
    """What a remove-content decision on ``case`` takes away.

    A case about one message or one post is already about the thing to remove;
    naming something else in it would act on content nobody reported. A case
    about a profile or a Duo is about a person, so the photo or message has to
    be named.
    """
    if content_ref is None:
        if case.subject_type is ReportSubject.MESSAGE:
            return "message", case.subject_id
        if case.subject_type is ReportSubject.POST:
            return "post", case.subject_id
        if case.subject_type is ReportSubject.DUO_NAME:
            return "duo_name", case.subject_id
    return _parse_content_ref(content_ref)


async def _remove_message(
    db: AsyncSession, message_id: uuid.UUID, sender_id: uuid.UUID | None
) -> tuple[str, uuid.UUID]:
    """Takes one message out of its Duo for both. ``sender_id`` pins it to the
    reported student when acting on a case."""
    query = select(DuoMessage).where(DuoMessage.id == message_id).with_for_update()
    if sender_id is not None:
        query = query.where(DuoMessage.sender_id == sender_id)
    message = await db.scalar(query)
    if message is None:
        if sender_id is not None:
            raise ModerationError("that message isn't the reported student's")
        raise _not_found("no such message", "content_not_found")
    if message.removed_at is None:
        message.removed_at = datetime.now(UTC)
        # Open chats drop it at once rather than on the next reload.
        emit(
            db,
            MESSAGE_REMOVED,
            {"duoId": str(message.match_id), "messageId": str(message.id)},
        )
    return f"message:{message.id}", message.sender_id


async def _remove_photo(
    db: AsyncSession, asset_id: uuid.UUID, owner_id: uuid.UUID | None
) -> tuple[str, uuid.UUID, MediaAsset]:
    query = select(MediaAsset.owner_id).where(MediaAsset.id == asset_id)
    if owner_id is not None:
        query = query.where(MediaAsset.owner_id == owner_id)
    owner = await db.scalar(query)
    if owner is None:
        if owner_id is not None:
            raise ModerationError("that photo isn't the reported student's")
        raise _not_found("no such photo", "content_not_found")
    # Moderators may take a finished profile below the photo minimum.
    asset = await delete_asset(db, owner, asset_id, profile_complete=False, ip_hash=None)
    await refresh_completeness(db, owner)
    return f"photo:{asset_id}", owner, asset


async def _remove_post(
    db: AsyncSession, post_id: uuid.UUID, author_id: uuid.UUID | None
) -> tuple[str, uuid.UUID]:
    query = select(CampusPost).where(CampusPost.id == post_id).with_for_update()
    if author_id is not None:
        query = query.where(CampusPost.author_id == author_id)
    post = await db.scalar(query)
    if post is None:
        if author_id is not None:
            raise ModerationError("that post isn't the reported student's")
        raise _not_found("no such post", "content_not_found")
    if post.hidden_at is None:
        post.hidden_at = datetime.now(UTC)
    return f"post:{post.id}", post.author_id


async def _remove_duo_name(
    db: AsyncSession, duo_id: uuid.UUID, named_by: uuid.UUID | None
) -> tuple[str, uuid.UUID]:
    """Takes a Duo's name down: the Duo leaves the board until both agree on another."""
    name = await db.scalar(select(DuoName).where(DuoName.match_id == duo_id).with_for_update())
    match = await db.get(Match, duo_id)
    if name is None or match is None:
        raise _not_found("no such Duo name", "content_not_found")
    owner = name.named_by_id or match.user_low_id
    if named_by is not None and owner != named_by:
        raise ModerationError("that name isn't the reported student's")
    await db.delete(name)
    match.version += 1
    emit(db, lifecycle.DUO_NAMED, {"duoId": str(duo_id)})
    return f"duo_name:{duo_id}", owner


async def _remove(
    db: AsyncSession, kind: ContentKind, content_id: uuid.UUID, owner_id: uuid.UUID | None
) -> tuple[str, uuid.UUID, MediaAsset | None]:
    """Removes one piece of content; returns its reference, its owner, and a photo
    asset to purge from storage once the decision has committed."""
    if kind == "message":
        ref, owner = await _remove_message(db, content_id, owner_id)
        return ref, owner, None
    if kind == "post":
        ref, owner = await _remove_post(db, content_id, owner_id)
        return ref, owner, None
    if kind == "duo_name":
        ref, owner = await _remove_duo_name(db, content_id, owner_id)
        return ref, owner, None
    return await _remove_photo(db, content_id, owner_id)


async def remove_content(
    db: AsyncSession,
    storage: ObjectStorage,
    *,
    kind: ContentKind,
    content_id: uuid.UUID,
    reason: str,
    operator: Operator,
) -> Decision:
    """Removes one photo, message, post or Duo name outside any case (the console's AD4)."""
    if kind not in CONTENT_KINDS:
        raise ModerationError(_CONTENT_HINT)
    reason, operator = _reason(reason), _operator(operator)
    ref, owner, removed = await _remove(db, kind, content_id, None)
    action_id = await _record(
        db,
        ModerationActionKind.REMOVE_CONTENT,
        operator=operator,
        reason=reason,
        target_user_id=owner,
        content_ref=ref,
    )
    await db.commit()
    if removed is not None:
        await purge(db, storage, [removed])
    return Decision(action_id=action_id, summary=f"removed {ref}")


# --- cases -----------------------------------------------------------------------------------


async def _bring_back_post(db: AsyncSession, case: ModerationCase) -> None:
    """A dismissed post case: what reports hid is shown again.

    Reports hide a post before anyone has looked, which is right for something
    harmful and wrong for something a few people simply wanted gone. A
    moderator dismissing the case is the second half of that bargain.
    """
    if case.subject_type is not ReportSubject.POST:
        return
    post = await db.scalar(
        select(CampusPost).where(CampusPost.id == case.subject_id).with_for_update()
    )
    if post is not None and post.hidden_at is not None:
        post.hidden_at = None


async def act_on_case(
    db: AsyncSession,
    storage: ObjectStorage,
    *,
    case_id: uuid.UUID,
    action: ModerationActionKind,
    reason: str,
    operator: Operator,
    content_ref: str | None = None,
) -> Decision:
    """Decides an open case and closes it."""
    if action not in CASE_ACTIONS:
        raise ModerationError(
            "a case is dismissed, warned, has content removed, or is "
            "resolved by suspending or banning"
        )
    reason, operator = _reason(reason), _operator(operator)
    # Locked, so two moderators deciding the same case at once take turns, and
    # the second finds it closed rather than applying a decision twice.
    case = await db.scalar(
        select(ModerationCase).where(ModerationCase.id == case_id).with_for_update()
    )
    if case is None:
        raise _not_found("no such case", "case_not_found")
    if case.status is not CaseStatus.OPEN:
        raise ModerationError("that case is already closed", code="case_closed", status=409)
    target = case.subject_user_id
    if target is None and action is not ModerationActionKind.DISMISS:
        raise ModerationError(
            "the reported account no longer exists: dismiss the case",
            code="account_deleted",
            status=409,
        )

    removed: MediaAsset | None = None
    stored_ref: str | None = None
    if target is None or action is ModerationActionKind.DISMISS:
        await _bring_back_post(db, case)
        summary = "dismissed"
    elif action is ModerationActionKind.WARN:
        summary = "warned"
    elif action is ModerationActionKind.REMOVE_CONTENT:
        kind, content_id = _case_content(case, content_ref)
        stored_ref, _owner, removed = await _remove(db, kind, content_id, target)
        summary = f"removed {stored_ref}"
    else:
        user = await _locked_user(db, target)
        summary = await _restrict(
            db,
            user,
            UserStatus.BANNED if action is ModerationActionKind.BAN else UserStatus.SUSPENDED,
        )

    action_id = await _record(
        db,
        action,
        operator=operator,
        reason=reason,
        target_user_id=target,
        case_id=case.id,
        content_ref=stored_ref,
    )
    if action is ModerationActionKind.WARN and target is not None:
        emit(db, MODERATION_WARNED, {"userId": str(target), "actionId": str(action_id)})
    case.status = CaseStatus.CLOSED
    case.resolution = action
    case.closed_at = datetime.now(UTC)
    await db.execute(
        update(Report)
        .where(Report.case_id == case.id)
        .values(
            status=ReportStatus.DISMISSED
            if action is ModerationActionKind.DISMISS
            else ReportStatus.ACTIONED
        )
    )
    await db.commit()
    if removed is not None:
        await purge(db, storage, [removed])
    return Decision(action_id=action_id, summary=f"case {case.id}: {summary}")
