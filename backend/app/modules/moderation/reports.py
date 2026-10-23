"""Reports (R1) and the moderation cases they open.

A student can report someone on their campus (``profile``), the other person in
one of their Duos (``duo``; the case can then reach that Duo's content, decision
D6), or one message the other person sent them (``message``: it disappears for
the reporter). Confessions became subjects in Phase 17, and Campus posts
(``post``) after it: three reports hide a post, as with a confession.

- One report per reporter per subject: reporting again changes nothing.
- The reported person disappears from the reporter's Discover (BR-29). A report
  doesn't end or hide a Duo: that's what blocking is for.
- Reports about one subject share its open **case**; the case counts them. A
  closed case stays closed: a new report opens a new case.
- The reporter is never revealed to the reported person, and what they write
  goes to moderators only (never the audit log or the application log).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import not_found, unprocessable
from app.core.rate_limit import Limit
from app.db.enums import CaseStatus, ReportSubject
from app.db.models import DuoMessage, Match, ModerationCase, Report
from app.modules.campus import service as campus
from app.modules.discovery.service import campus_profile
from app.modules.duos import lifecycle
from app.modules.duos.service import duo_not_found
from app.modules.moderation.schemas import ReportCreate

REPORTS_PER_DAY = Limit("report", 30, 86_400)


async def _duo_partner(db: AsyncSession, reporter_id: uuid.UUID, duo_id: uuid.UUID) -> uuid.UUID:
    """The other person in a Duo the reporter is in. An ended Duo can still be
    reported: what happened there may be why it ended."""
    match = await db.scalar(
        select(Match).where(
            Match.id == duo_id,
            or_(Match.user_low_id == reporter_id, Match.user_high_id == reporter_id),
        )
    )
    if match is None:
        raise duo_not_found()
    return lifecycle.partner_of(match, reporter_id)


async def _message_sender(
    db: AsyncSession, reporter_id: uuid.UUID, message_id: uuid.UUID
) -> uuid.UUID:
    """Who sent a message in one of the reporter's Duos."""
    sender = await db.scalar(
        select(DuoMessage.sender_id)
        .join(Match, Match.id == DuoMessage.match_id)
        .where(
            DuoMessage.id == message_id,
            or_(Match.user_low_id == reporter_id, Match.user_high_id == reporter_id),
        )
    )
    if sender is None:
        raise not_found("message_not_found", "That message isn't available.")
    return sender


async def _open_case(
    db: AsyncSession, subject: ReportSubject, subject_id: uuid.UUID, subject_user_id: uuid.UUID
) -> uuid.UUID:
    """The subject's open case, with this report counted (created if needed, race-safe)."""
    case_id = await db.scalar(
        insert(ModerationCase)
        .values(
            subject_type=subject,
            subject_id=subject_id,
            subject_user_id=subject_user_id,
            status=CaseStatus.OPEN,
            report_count=1,
        )
        .on_conflict_do_update(
            index_elements=[ModerationCase.subject_type, ModerationCase.subject_id],
            index_where=text("status = 'open'"),
            set_={"report_count": ModerationCase.report_count + 1, "updated_at": text("now()")},
        )
        .returning(ModerationCase.id)
    )
    if case_id is None:  # the upsert always returns a row
        raise RuntimeError("case missing after upsert")
    return case_id


async def file_report(
    db: AsyncSession,
    reporter_id: uuid.UUID,
    college_id: uuid.UUID,
    body: ReportCreate,
    ip_hash: str | None,
) -> uuid.UUID:
    """Records the report and returns the reported person's account id."""
    subject = ReportSubject(body.subject_type)
    if subject is ReportSubject.DUO:
        subject_id = body.subject_id
        subject_user_id = await _duo_partner(db, reporter_id, body.subject_id)
        target_type = "duo"
    elif subject is ReportSubject.MESSAGE:
        subject_id = body.subject_id
        subject_user_id = await _message_sender(db, reporter_id, body.subject_id)
        target_type = "message"
    elif subject is ReportSubject.CONFESSION:
        from app.db.models.confessions import Confession

        subject_id = body.subject_id
        confession = await db.get(Confession, body.subject_id)
        if confession is None:
            raise not_found("confession_not_found", "Confession not found.")
        subject_user_id = confession.author_id
        target_type = "confession"
    elif subject is ReportSubject.POST:
        subject_id = body.subject_id
        subject_user_id = await campus.reported_post_author(db, college_id, body.subject_id)
        target_type = "post"
    else:
        subject_user_id = await campus_profile(db, college_id, body.subject_id)
        subject_id = subject_user_id
        target_type = "user"
    if subject_user_id == reporter_id:
        raise unprocessable("cannot_report_self", "You can't report yourself.")
    report_id = await db.scalar(
        insert(Report)
        .values(
            reporter_id=reporter_id,
            subject_type=subject,
            subject_id=subject_id,
            subject_user_id=subject_user_id,
            reason=body.reason,
            detail=body.detail or None,
        )
        .on_conflict_do_nothing(
            index_elements=[Report.reporter_id, Report.subject_type, Report.subject_id]
        )
        .returning(Report.id)
    )
    if report_id is not None:
        case_id = await _open_case(db, subject, subject_id, subject_user_id)
        report = await db.get(Report, report_id)
        if report is not None:
            report.case_id = case_id
        if subject is ReportSubject.CONFESSION:
            confession = await db.get(Confession, subject_id)
            if confession is not None:
                confession.report_count += 1
                if confession.report_count >= 3 and confession.hidden_at is None:
                    confession.hidden_at = datetime.now(UTC)
        elif subject is ReportSubject.POST:
            await campus.count_report(db, subject_id)
        # The reason only: what they wrote goes to moderators, not the audit log.
        record_audit(
            db,
            "safety.reported",
            actor_user_id=reporter_id,
            target_type=target_type,
            target_id=subject_id,
            ip_hash=ip_hash,
            details={"reason": body.reason.value},
        )
    await db.commit()
    return subject_user_id
