"""What operators see of moderation (``python -m app.cli moderation``), as text.

Reports show their reason and what the reporter wrote; the reporter appears as a
short reference, not by name or email (enough to spot one person reporting a
lot). The reported student's photos are listed by id, for ``act … remove_content
--content photo:<id>``.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.crypto import FieldCipher
from app.db.enums import CaseStatus, MediaStatus, ReportSubject
from app.db.models import (
    DuoMessage,
    MediaAsset,
    ModerationAction,
    ModerationCase,
    ProfilePhoto,
    Report,
    User,
)
from app.modules.chat.summary import decrypt_text
from app.modules.moderation.actions import ModerationError


def _reference(user_id: uuid.UUID) -> str:
    return user_id.hex[-8:]


async def _email(db: AsyncSession, user_id: uuid.UUID | None) -> str:
    if user_id is None:
        return "(account deleted)"
    user = await db.get(User, user_id)
    return f"{user.email} [{user.status.value}]" if user else "(account deleted)"


async def list_cases(db: AsyncSession, *, status: CaseStatus, limit: int) -> str:
    cases = (
        await db.scalars(
            select(ModerationCase)
            .where(ModerationCase.status == status)
            .order_by(ModerationCase.updated_at.desc())
            .limit(max(1, min(limit, 200)))
        )
    ).all()
    lines = []
    for case in cases:
        lines.append(
            f"{case.id}  {case.subject_type.value:<7}  {case.report_count} report(s)  "
            f"{await _email(db, case.subject_user_id)}  updated {case.updated_at:%Y-%m-%d %H:%M}"
            + (f"  [{case.resolution.value}]" if case.resolution else "")
        )
    return "\n".join(lines) or f"no {status.value} cases"


async def show_case(
    db: AsyncSession,
    *,
    case_id: uuid.UUID,
    cipher: FieldCipher | None = None,
    operator: str | None = None,
) -> str:
    """One case. A reported message's text is shown only with the key (``cipher``),
    and every such view is audited with the operator's name."""
    case = await db.get(ModerationCase, case_id)
    if case is None:
        raise ModerationError("no such case")
    lines = [
        f"case {case.id} ({case.status.value}"
        + (f", {case.resolution.value}" if case.resolution else "")
        + ")",
        f"about: {case.subject_type.value} {case.subject_id}",
        f"reported: {await _email(db, case.subject_user_id)}",
        "",
        "reports:",
    ]
    reports = (
        await db.scalars(
            select(Report).where(Report.case_id == case.id).order_by(Report.created_at)
        )
    ).all()
    for report in reports:
        lines.append(
            f"  {report.created_at:%Y-%m-%d %H:%M}  {report.reason.value}  "
            f"by {_reference(report.reporter_id)}"
        )
        if report.detail:
            lines.append(f'    "{report.detail}"')
    if case.subject_type is ReportSubject.MESSAGE and cipher is not None:
        message = await db.get(DuoMessage, case.subject_id)
        if message is not None:
            lines += [
                "",
                f"the reported message (#{message.seq}):",
                f"  {decrypt_text(cipher, message)}",
            ]
            lines.append(f"  remove it with --content message:{message.id}")
            record_audit(
                db,
                "moderation.content_viewed",
                target_type="message",
                target_id=message.id,
                details={"operator": operator or "unknown", "case": str(case.id)},
            )
            await db.commit()
    if case.subject_user_id is not None:
        photos = (
            await db.scalars(
                select(MediaAsset.id)
                .join(ProfilePhoto, ProfilePhoto.media_asset_id == MediaAsset.id)
                .where(
                    ProfilePhoto.user_id == case.subject_user_id,
                    MediaAsset.status == MediaStatus.READY,
                )
                .order_by(ProfilePhoto.position)
            )
        ).all()
        lines += ["", "their profile photos:", *(f"  photo:{photo}" for photo in photos)]
        history = (
            await db.scalars(
                select(ModerationAction)
                .where(ModerationAction.target_user_id == case.subject_user_id)
                .order_by(ModerationAction.created_at)
            )
        ).all()
        if history:
            lines += ["", "earlier decisions about them:"]
            lines += [
                f"  {action.created_at:%Y-%m-%d %H:%M}  {action.action.value}  "
                f"by {action.actor_label or 'admin'}: {action.reason}"
                for action in history
            ]
    return "\n".join(lines)
