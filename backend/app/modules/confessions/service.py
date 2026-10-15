"""Confessions business logic and database queries (Phase 17).

Rules (D7, D8):
- Anonymous to all students (no user identity exposed).
- Scoped to viewer's college.
- Sorts: latest, loved, mine.
- Loves: idempotent toggle.
- Deletion: author only.
- Reports: integrated with moderation; auto-hides after 3 reports (D8).
- Blocks: students do not see confessions from blocked or blocking users.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import not_found, unprocessable
from app.db.enums import ReportReason, ReportSubject
from app.db.models.confessions import Confession, ConfessionLove
from app.db.models.discovery import Block, Report
from app.db.models.moderation import ModerationCase
from app.modules.confessions.rules import validate_confession_text
from app.modules.confessions.schemas import (
    ConfessionCreateIn,
    ConfessionOut,
    ConfessionReportIn,
    ConfessionSort,
    LoveResponse,
)


async def list_confessions(
    db: AsyncSession,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    sort: ConfessionSort = "latest",
    limit: int = 50,
) -> list[ConfessionOut]:
    """Fetches confessions on the wall for the viewer's college.

    Applies blocking, reporting, and moderation filtering without revealing
    authorship.
    """
    # 1. Blocked/blocking users
    blocked_subq = select(Block.blocked_id).where(Block.blocker_id == user_id)
    blocking_subq = select(Block.blocker_id).where(Block.blocked_id == user_id)

    # 2. Confessions reported by viewer
    reported_subq = select(Report.subject_id).where(
        Report.reporter_id == user_id,
        Report.subject_type == ReportSubject.CONFESSION,
    )

    query = select(Confession).where(
        Confession.college_id == college_id,
        Confession.author_id.not_in(blocked_subq),
        Confession.author_id.not_in(blocking_subq),
        Confession.id.not_in(reported_subq),
    )

    if sort == "mine":
        # Viewer's own confessions
        query = query.where(Confession.author_id == user_id).order_by(
            Confession.created_at.desc(), Confession.id.desc()
        )
    else:
        # Hide auto-hidden / moderated posts
        query = query.where(Confession.hidden_at.is_(None))
        if sort == "loved":
            query = query.order_by(
                Confession.loves_count.desc(),
                Confession.created_at.desc(),
                Confession.id.desc(),
            )
        else:  # "latest"
            query = query.order_by(Confession.created_at.desc(), Confession.id.desc())

    query = query.limit(limit)
    result = await db.scalars(query)
    confessions = list(result.all())

    if not confessions:
        return []

    confession_ids = [c.id for c in confessions]
    # Check which confessions are loved by the viewer
    loved_result = await db.scalars(
        select(ConfessionLove.confession_id).where(
            ConfessionLove.user_id == user_id,
            ConfessionLove.confession_id.in_(confession_ids),
        )
    )
    loved_set = set(loved_result.all())

    return [
        ConfessionOut(
            id=c.id,
            text=c.text,
            created_at=c.created_at,
            loves=c.loves_count,
            loved_by_me=c.id in loved_set,
            mine=c.author_id == user_id,
            username="student",
        )
        for c in confessions
    ]


async def create_confession(
    db: AsyncSession,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    body: ConfessionCreateIn,
) -> ConfessionOut:
    """Validates and creates a new confession post."""
    cleaned_text, error = validate_confession_text(body.text)
    if error is not None:
        raise unprocessable("invalid_confession", error)

    confession = Confession(
        college_id=college_id,
        author_id=user_id,
        text=cleaned_text,
    )
    db.add(confession)
    await db.commit()
    await db.refresh(confession)

    return ConfessionOut(
        id=confession.id,
        text=confession.text,
        created_at=confession.created_at,
        loves=0,
        loved_by_me=False,
        mine=True,
        username="student",
    )


async def toggle_love(
    db: AsyncSession,
    user_id: uuid.UUID,
    confession_id: uuid.UUID,
) -> LoveResponse:
    """Toggles love on a confession (idempotent per student)."""
    confession = await db.get(Confession, confession_id)
    if confession is None or confession.hidden_at is not None:
        raise not_found("confession_not_found", "Confession not found.")

    existing = await db.scalar(
        select(ConfessionLove).where(
            ConfessionLove.confession_id == confession_id,
            ConfessionLove.user_id == user_id,
        )
    )

    if existing is not None:
        await db.delete(existing)
        confession.loves_count = max(0, confession.loves_count - 1)
        loved_by_me = False
    else:
        db.add(ConfessionLove(confession_id=confession_id, user_id=user_id))
        confession.loves_count += 1
        loved_by_me = True

    await db.commit()
    await db.refresh(confession)

    return LoveResponse(loves=confession.loves_count, loved_by_me=loved_by_me)


async def delete_confession(
    db: AsyncSession,
    user_id: uuid.UUID,
    confession_id: uuid.UUID,
) -> None:
    """Deletes one of the student's own confessions."""
    confession = await db.get(Confession, confession_id)
    if confession is None or confession.author_id != user_id:
        raise not_found("confession_not_found", "Confession not found.")

    await db.delete(confession)
    await db.commit()


async def report_confession(
    db: AsyncSession,
    reporter_id: uuid.UUID,
    confession_id: uuid.UUID,
    body: ConfessionReportIn,
    ip_hash: str | None = None,
) -> None:
    """Reports a confession. Automatically hides if 3 distinct reports accumulate (D8)."""
    confession = await db.get(Confession, confession_id)
    if confession is None:
        raise not_found("confession_not_found", "Confession not found.")

    if confession.author_id == reporter_id:
        raise unprocessable("cannot_report_self", "You cannot report your own confession.")

    # Deduplicate report
    reason_map = {
        "names_someone": ReportReason.NAMES_SOMEONE,
        "harassment": ReportReason.HARASSMENT,
        "fake_or_spam": ReportReason.FAKE_OR_SPAM,
        "other": ReportReason.OTHER,
    }
    db_reason = reason_map.get(body.reason, ReportReason.OTHER)

    report_id = await db.scalar(
        insert(Report)
        .values(
            reporter_id=reporter_id,
            subject_type=ReportSubject.CONFESSION,
            subject_id=confession.id,
            subject_user_id=confession.author_id,
            reason=db_reason,
            detail=body.detail or None,
        )
        .on_conflict_do_nothing(
            index_elements=[Report.reporter_id, Report.subject_type, Report.subject_id]
        )
        .returning(Report.id)
    )

    if report_id is not None:
        # Open or update moderation case
        case_id = await db.scalar(
            insert(ModerationCase)
            .values(
                subject_type=ReportSubject.CONFESSION,
                subject_id=confession.id,
                subject_user_id=confession.author_id,
                report_count=1,
            )
            .on_conflict_do_update(
                index_elements=[ModerationCase.subject_type, ModerationCase.subject_id],
                set_={
                    "report_count": ModerationCase.report_count + 1,
                    "updated_at": func.now(),
                },
            )
            .returning(ModerationCase.id)
        )
        report = await db.get(Report, report_id)
        if report is not None:
            report.case_id = case_id

        confession.report_count += 1
        # D8 threshold: 3 distinct reports triggers auto-hide
        if confession.report_count >= 3 and confession.hidden_at is None:
            confession.hidden_at = datetime.now(UTC)

        record_audit(
            db,
            "safety.reported",
            actor_user_id=reporter_id,
            target_type="confession",
            target_id=confession.id,
            ip_hash=ip_hash,
            details={"reason": db_reason.value},
        )

    await db.commit()
