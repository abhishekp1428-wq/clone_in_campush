"""Moderation decisions: on a case, or on an account directly.

Every decision is an append-only ``moderation_actions`` row naming who made it
and why, plus an audit entry, in the same transaction as its effect:

- **dismiss**: closes the case; nothing happens to anyone.
- **warn**: recorded, and delivered to the student in the app (the
  ``moderation.warned`` event; notifications arrive in Phase 18).
- **remove content**: ``photo:<asset id>`` takes one photo off the reported
  student's profile and deletes it; ``message:<message id>`` takes one of their
  messages out of the Duo for both (confessions join in Phase 17).
- **suspend**: the student is signed out everywhere and disappears for
  everyone (Discover, matches, Duos) until restored.
- **ban**: as suspend, and permanently: their Duos end for both.
- **restore**: lifts a suspension or ban. Duos a ban ended stay ended.

Acting on a case closes it (its reports become actioned or dismissed).
Operators act through ``python -m app.cli moderation`` until the console
(Phase 20); the console's admins will be ``Operator.user_id``.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.db.enums import (
    CaseStatus,
    MatchEndReason,
    ModerationActionKind,
    ReportStatus,
    UserStatus,
)
from app.db.models import (
    DuoMessage,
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
CASE_ACTIONS = (
    ModerationActionKind.DISMISS,
    ModerationActionKind.WARN,
    ModerationActionKind.REMOVE_CONTENT,
    ModerationActionKind.SUSPEND,
    ModerationActionKind.BAN,
)


class ModerationError(Exception):
    """A request the operator should correct (unknown case, missing reason…)."""


@dataclass(frozen=True)
class Operator:
    """Who decided: an admin account (Phase 20) or a named CLI operator."""

    label: str
    user_id: uuid.UUID | None = None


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
    return Operator(label=label[:100], user_id=operator.user_id)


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
        actor_label=operator.label,
    )
    db.add(row)
    await db.flush()
    record_audit(
        db,
        f"moderation.{action.value}",
        actor_user_id=operator.user_id,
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
        raise ModerationError("no such account")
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
    if user.status is UserStatus.DELETED:
        raise ModerationError("that account was deleted")
    user.status = status
    sessions = await _sign_out_everywhere(db, user.id)
    ended = 0
    if status is UserStatus.BANNED:
        ended = await lifecycle.end_all_of(db, user.id, MatchEndReason.BANNED)
    emit(db, ACCOUNT_RESTRICTED, {"userId": str(user.id), "status": status.value})
    return f"{user.email}: {status.value}, {sessions} session(s) ended, {ended} Duo(s) ended"


async def _restore(db: AsyncSession, user: User) -> str:
    if user.status not in (UserStatus.SUSPENDED, UserStatus.BANNED):
        raise ModerationError(f"{user.email} isn't suspended or banned")
    user.status = UserStatus.ACTIVE
    return f"{user.email}: active again (they sign in afresh)"


async def act_on_account(
    db: AsyncSession,
    *,
    email: str,
    action: ModerationActionKind,
    reason: str,
    operator: Operator,
) -> Decision:
    """Suspend, ban or restore an account outside any case."""
    if action not in (
        ModerationActionKind.SUSPEND,
        ModerationActionKind.BAN,
        ModerationActionKind.RESTORE,
    ):
        raise ModerationError("an account can be suspended, banned or restored")
    reason, operator = _reason(reason), _operator(operator)
    user_id = await db.scalar(select(User.id).where(User.email == email.strip().lower()))
    if user_id is None:
        raise ModerationError(f"no account for {email}")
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


# --- cases -----------------------------------------------------------------------------------


def _content_ref(content_ref: str | None) -> tuple[str, uuid.UUID]:
    kind, _, value = (content_ref or "").partition(":")
    try:
        if kind not in ("photo", "message"):
            raise ValueError(kind)
        return kind, uuid.UUID(value)
    except ValueError as exc:
        raise ModerationError(
            "say what to remove: --content photo:<photo id> or message:<message id>"
        ) from exc


async def _remove_message(db: AsyncSession, sender_id: uuid.UUID, message_id: uuid.UUID) -> str:
    message = await db.scalar(
        select(DuoMessage)
        .where(DuoMessage.id == message_id, DuoMessage.sender_id == sender_id)
        .with_for_update()
    )
    if message is None:
        raise ModerationError("that message isn't the reported student's")
    if message.removed_at is None:
        message.removed_at = datetime.now(UTC)
        emit(
            db,
            MESSAGE_REMOVED,
            {"duoId": str(message.match_id), "messageId": str(message.id)},
        )
    return f"message:{message.id}"


async def _remove_photo(
    db: AsyncSession, owner_id: uuid.UUID, asset_id: uuid.UUID
) -> tuple[str, MediaAsset]:
    owned = await db.scalar(
        select(MediaAsset.id).where(MediaAsset.id == asset_id, MediaAsset.owner_id == owner_id)
    )
    if owned is None:
        raise ModerationError("that photo isn't the reported student's")
    # Moderators may take a finished profile below the photo minimum.
    asset = await delete_asset(db, owner_id, asset_id, profile_complete=False, ip_hash=None)
    await refresh_completeness(db, owner_id)
    return f"photo:{asset_id}", asset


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
    case = await db.scalar(
        select(ModerationCase).where(ModerationCase.id == case_id).with_for_update()
    )
    if case is None:
        raise ModerationError("no such case")
    if case.status is not CaseStatus.OPEN:
        raise ModerationError("that case is already closed")
    target = case.subject_user_id
    if target is None and action is not ModerationActionKind.DISMISS:
        raise ModerationError("the reported account no longer exists: dismiss the case")

    removed: MediaAsset | None = None
    stored_ref: str | None = None
    if target is None or action is ModerationActionKind.DISMISS:
        summary = "dismissed"
    elif action is ModerationActionKind.WARN:
        summary = "warned"
    elif action is ModerationActionKind.REMOVE_CONTENT:
        kind, content_id = _content_ref(content_ref)
        if kind == "message":
            stored_ref = await _remove_message(db, target, content_id)
        else:
            stored_ref, removed = await _remove_photo(db, target, content_id)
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
