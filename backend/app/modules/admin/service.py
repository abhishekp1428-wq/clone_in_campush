"""Admin service: Case queue, moderation actions, content removal, and auditing (Phase 20).

Enforces:
- Least privilege role execution.
- Mandatory audit logging on every administrative action.
- Auditing when viewing private held content (messages, red flags).
- Session revocation on suspension and ban.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.crypto import FieldCipher
from app.core.errors import AppError, not_found, too_many_requests, unauthorized
from app.core.rate_limit import Limit, RateLimiter
from app.core.security import keyed_hash
from app.db.enums import (
    CaseStatus,
    EntitlementSource,
    ModerationActionKind,
    ReportSubject,
    UserStatus,
)
from app.db.models.admin import AdminSession, AdminUser
from app.db.models.audit import AuditLog
from app.db.models.billing import Entitlement, Plan
from app.db.models.campus import CampusPost
from app.db.models.chat import DuoMessage
from app.db.models.colleges import College, CollegeMembership
from app.db.models.confessions import Confession
from app.db.models.discovery import Report
from app.db.models.identity import User, UserSession
from app.db.models.likes import Match
from app.db.models.media import MediaAsset
from app.db.models.moderation import ModerationAction, ModerationCase
from app.db.models.profiles import Profile
from app.modules.admin import totp
from app.modules.admin.deps import ADMIN_SESSION_IDLE_MINUTES
from app.modules.admin.schemas import (
    AdminLoginIn,
    AdminLoginOut,
    AuditLogOut,
    CaseActionIn,
    CaseDetailOut,
    CaseSummaryOut,
    ContentRemoveIn,
    GrantEntitlementIn,
    ReportDetailOut,
    RevokeEntitlementIn,
    UserActionIn,
    UserSummaryOut,
)
from app.modules.idcheck import service as idcheck
from app.modules.idcheck.schemas import IdCheckReviewOut
from app.modules.media.service import MediaUrls

# A code is one of a million, and three are accepted at any moment (one step either
# side of now), so with nothing in the way a guesser who knows an operator's address
# needs a few hundred thousand tries: hours at the speed one server answers. Five
# wrong ones per address every 15 minutes puts that years away, and an operator who
# mistypes waits out the rest of the 15 minutes. The flip side: someone who knows the
# address can keep that operator out of the console, never in, and the CLI still works.
WRONG_SIGN_INS_PER_ADDRESS = Limit("admin_sign_in_address", 5, 15 * 60)
# One network working through a list of addresses.
WRONG_SIGN_INS_PER_NETWORK = Limit("admin_sign_in_network", 20, 60 * 60)


def _refused() -> AppError:
    # The same answer for an unknown address, a revoked one and a wrong code: a
    # different one for the code would tell a guesser which addresses are operators.
    return unauthorized("invalid_admin_credentials", "That address and code don't match.")


async def login_admin(
    db: AsyncSession,
    body: AdminLoginIn,
    limiter: RateLimiter,
    secret: str,
    ip_hash: str | None,
) -> AdminLoginOut:
    """Authenticates an admin and issues a short-lived session."""
    email = body.email.strip().lower()
    # Only refusals count, and the check comes first: once an address has used its
    # wrong sign-ins, even the right code waits, or the limit would only slow a
    # guesser down until the window turned over.
    limits = [(WRONG_SIGN_INS_PER_ADDRESS, keyed_hash(secret, "admin_email", email))]
    if ip_hash:
        limits.append((WRONG_SIGN_INS_PER_NETWORK, ip_hash))
    for limit, identifier in limits:
        retry_after = await limiter.retry_after_if_full(limit, identifier)
        if retry_after is not None:
            raise too_many_requests(
                retry_after, "admin_sign_in_locked", "Too many wrong codes. Try again later."
            )

    async def refuse() -> AppError:
        for limit, identifier in limits:
            await limiter.record(limit, identifier)
        return _refused()

    admin = await db.scalar(select(AdminUser).where(AdminUser.email == email))
    if admin is None or not admin.is_active:
        raise await refuse()

    # The second factor is checked against the account's enrolled TOTP secret.
    # Accepting any six digits made every admin address its own way in, which
    # is the whole console: suspensions, held content, paid plans.
    step = totp.verify(
        admin.totp_secret,
        body.code,
        now=datetime.now(UTC).timestamp(),
        after_step=admin.totp_last_step,
    )
    if step is None:
        record_audit(
            db,
            "admin.login_refused",
            actor_admin_id=admin.id,
            target_type="admin_user",
            target_id=admin.id,
            details={"actor_label": admin.email, "reason": "invalid_code"},
        )
        await db.commit()
        raise await refuse()
    # Spending the step stops an observed code being replayed inside its window.
    admin.totp_last_step = step

    token = secrets.token_hex(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=ADMIN_SESSION_IDLE_MINUTES)

    session = AdminSession(
        admin_id=admin.id,
        token_hash=token_hash,
        expires_at=expires_at,
        last_seen_at=now,
    )
    db.add(session)
    admin.last_login_at = now

    record_audit(
        db,
        "admin.logged_in",
        actor_admin_id=admin.id,
        target_type="admin_user",
        target_id=admin.id,
        details={"actor_label": f"{admin.email} ({admin.role.value})"},
    )

    await db.commit()

    return AdminLoginOut(
        token=token,
        email=admin.email,
        role=admin.role,
        expires_at=expires_at,
    )


async def list_cases(
    db: AsyncSession,
    status_filter: CaseStatus | None = None,
    subject_type_filter: ReportSubject | None = None,
    limit: int = 50,
) -> list[CaseSummaryOut]:
    """Lists moderation cases ordered by report count and recency."""
    query = select(ModerationCase)
    if status_filter:
        query = query.where(ModerationCase.status == status_filter)
    if subject_type_filter:
        query = query.where(ModerationCase.subject_type == subject_type_filter)

    query = query.order_by(
        ModerationCase.report_count.desc(), ModerationCase.updated_at.desc()
    ).limit(limit)
    cases = list((await db.scalars(query)).all())

    return [
        CaseSummaryOut(
            id=c.id,
            subject_type=c.subject_type,
            subject_id=c.subject_id,
            subject_user_id=c.subject_user_id,
            status=c.status,
            report_count=c.report_count,
            resolution=c.resolution,
            closed_at=c.closed_at,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in cases
    ]


async def get_case_detail(
    db: AsyncSession,
    case_id: uuid.UUID,
    admin: AdminUser,
    field_cipher: FieldCipher | None = None,
    urls: MediaUrls | None = None,
) -> CaseDetailOut:
    """Fetches case details, all filed reports, and held content with auditing."""
    case = await db.get(ModerationCase, case_id)
    if case is None:
        raise not_found("case_not_found", "Moderation case not found.")

    reports_result = await db.scalars(
        select(Report).where(Report.case_id == case.id).order_by(Report.created_at.desc())
    )
    reports = list(reports_result.all())

    held_content: dict[str, Any] = {}
    if case.subject_type == ReportSubject.CONFESSION:
        confession = await db.get(Confession, case.subject_id)
        if confession:
            held_content = {
                "confession_id": str(confession.id),
                "text": confession.text,
                "loves_count": confession.loves_count,
                "report_count": confession.report_count,
                "created_at": confession.created_at.isoformat(),
            }
    elif case.subject_type == ReportSubject.MESSAGE:
        message = await db.get(DuoMessage, case.subject_id)
        if message:
            text = "[encrypted]"
            if field_cipher:
                with suppress(Exception):
                    text = field_cipher.decrypt(
                        message.body,
                        purpose="duo-message",
                        owner=str(message.match_id),
                    )
            held_content = {
                "message_id": str(message.id),
                "text": text,
                "sender_id": str(message.sender_id),
                "created_at": message.created_at.isoformat(),
            }
            # Mandatory audit log when an operator views held message content
            record_audit(
                db,
                "safety.held_content_viewed",
                actor_admin_id=admin.id,
                target_type="message",
                target_id=message.id,
                details={
                    "case_id": str(case.id),
                    "actor_label": f"{admin.email} ({admin.role.value})",
                },
            )
            await db.commit()
    elif case.subject_type == ReportSubject.POST:
        post = await db.get(CampusPost, case.subject_id)
        if post:
            photo_url = None
            asset = await db.get(MediaAsset, post.media_asset_id)
            if urls is not None and asset is not None:
                photos = await urls.photos([asset])
                photo_url = photos[0].url if photos else None
            held_content = {
                "post_id": str(post.id),
                "caption": post.caption,
                "photo_url": photo_url,
                "report_count": post.report_count,
                "hidden": post.hidden_at is not None,
                "created_at": post.created_at.isoformat(),
                "expires_at": post.expires_at.isoformat(),
            }
    elif case.subject_type == ReportSubject.PROFILE:
        profile = await db.scalar(select(Profile).where(Profile.user_id == case.subject_id))
        if profile:
            held_content = {
                "public_id": profile.public_id,
                "name": profile.name,
                "program": profile.program,
                "year": profile.year,
            }
    elif case.subject_type == ReportSubject.DUO:
        match = await db.get(Match, case.subject_id)
        if match:
            held_content = {
                "match_id": str(match.id),
                "status": match.status.value,
            }

    summary = CaseSummaryOut(
        id=case.id,
        subject_type=case.subject_type,
        subject_id=case.subject_id,
        subject_user_id=case.subject_user_id,
        status=case.status,
        report_count=case.report_count,
        resolution=case.resolution,
        closed_at=case.closed_at,
        created_at=case.created_at,
        updated_at=case.updated_at,
    )

    return CaseDetailOut(
        case=summary,
        reports=[
            ReportDetailOut(
                id=r.id,
                reporter_id=r.reporter_id,
                reason=r.reason,
                detail=r.detail,
                created_at=r.created_at,
            )
            for r in reports
        ],
        held_content=held_content,
    )


async def act_on_case(
    db: AsyncSession,
    case_id: uuid.UUID,
    body: CaseActionIn,
    admin: AdminUser,
) -> None:
    """Applies a moderation decision to a case and its target subject."""
    case = await db.get(ModerationCase, case_id)
    if case is None:
        raise not_found("case_not_found", "Moderation case not found.")

    now = datetime.now(UTC)
    case.status = CaseStatus.CLOSED
    case.resolution = body.action
    case.closed_at = now
    case.updated_at = now

    # Record append-only moderation action
    action_row = ModerationAction(
        case_id=case.id,
        target_user_id=case.subject_user_id,
        action=body.action,
        reason=body.reason,
        content_ref=body.content_ref,
        actor_admin_id=admin.id,
        actor_label=f"{admin.email} ({admin.role.value})",
    )
    db.add(action_row)

    # Apply target state change
    if case.subject_user_id is not None:
        user = await db.get(User, case.subject_user_id)
        if user is not None:
            if body.action == ModerationActionKind.SUSPEND:
                user.status = UserStatus.SUSPENDED
                # Revoke all open sessions at once
                await db.execute(
                    update(UserSession)
                    .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
                    .values(revoked_at=now)
                )
            elif body.action == ModerationActionKind.BAN:
                user.status = UserStatus.BANNED
                await db.execute(
                    update(UserSession)
                    .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
                    .values(revoked_at=now)
                )
            elif body.action == ModerationActionKind.RESTORE:
                user.status = UserStatus.ACTIVE

    if (
        body.action == ModerationActionKind.REMOVE_CONTENT
        and case.subject_type == ReportSubject.CONFESSION
    ):
        confession = await db.get(Confession, case.subject_id)
        if confession is not None:
            confession.hidden_at = now
    if (
        body.action == ModerationActionKind.REMOVE_CONTENT
        and case.subject_type == ReportSubject.POST
    ):
        post = await db.get(CampusPost, case.subject_id)
        if post is not None:
            post.hidden_at = now

    record_audit(
        db,
        f"moderation.{body.action.value}",
        actor_admin_id=admin.id,
        target_type=case.subject_type.value,
        target_id=case.subject_id,
        details={
            "case_id": str(case.id),
            "reason": body.reason,
            "actor_label": f"{admin.email} ({admin.role.value})",
        },
    )

    await db.commit()


async def remove_content(
    db: AsyncSession,
    body: ContentRemoveIn,
    admin: AdminUser,
) -> None:
    """Direct content removal by a moderator or admin."""
    now = datetime.now(UTC)
    if body.subject_type == "confession":
        confession = await db.get(Confession, body.subject_id)
        if confession is None:
            raise not_found("content_not_found", "Confession not found.")
        confession.hidden_at = now
    elif body.subject_type == "message":
        message = await db.get(DuoMessage, body.subject_id)
        if message is None:
            raise not_found("content_not_found", "Message not found.")
        message.removed_at = now
    elif body.subject_type == "post":
        post = await db.get(CampusPost, body.subject_id)
        if post is None:
            raise not_found("content_not_found", "Post not found.")
        post.hidden_at = now

    record_audit(
        db,
        "content.removed",
        actor_admin_id=admin.id,
        target_type=body.subject_type,
        target_id=body.subject_id,
        details={
            "reason": body.reason,
            "actor_label": f"{admin.email} ({admin.role.value})",
        },
    )
    await db.commit()


async def get_user_summary(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> UserSummaryOut:
    """Provides a privacy-safe user summary for support and moderation."""
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "User not found.")

    membership = await db.scalar(
        select(CollegeMembership).where(CollegeMembership.user_id == user.id)
    )
    reports_against = (
        await db.scalar(
            select(func.count()).select_from(Report).where(Report.subject_user_id == user.id)
        )
        or 0
    )

    return UserSummaryOut(
        user_id=user.id,
        email=user.email,
        status=user.status,
        human_verified=user.human_verified_at is not None,
        college_name=membership.college_id.hex if membership else None,
        created_at=user.created_at,
        reports_against_count=reports_against,
    )


async def user_action(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: UserActionIn,
    admin: AdminUser,
) -> None:
    """Suspends, bans, or restores a student account."""
    user = await db.get(User, user_id)
    if user is None:
        raise not_found("user_not_found", "User not found.")

    now = datetime.now(UTC)
    if body.action == "suspend":
        user.status = UserStatus.SUSPENDED
        await db.execute(
            update(UserSession)
            .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
    elif body.action == "ban":
        user.status = UserStatus.BANNED
        await db.execute(
            update(UserSession)
            .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
    elif body.action == "restore":
        user.status = UserStatus.ACTIVE

    record_audit(
        db,
        f"user.{body.action}",
        actor_admin_id=admin.id,
        target_type="user",
        target_id=user.id,
        details={
            "reason": body.reason,
            "actor_label": f"{admin.email} ({admin.role.value})",
        },
    )
    await db.commit()


async def grant_entitlement(
    db: AsyncSession,
    body: GrantEntitlementIn,
    admin: AdminUser,
) -> None:
    """Grants a student a paid plan entitlement (operator grant)."""
    user = await db.get(User, body.user_id)
    if user is None:
        raise not_found("user_not_found", "User not found.")

    plan = await db.get(Plan, body.plan_id)
    if plan is None:
        raise not_found("plan_not_found", "Plan not found.")

    now = datetime.now(UTC)
    valid_until = now + timedelta(days=body.days)

    entitlement = Entitlement(
        user_id=user.id,
        plan_id=plan.id,
        source=EntitlementSource.ADMIN_GRANT,
        valid_from=now,
        valid_until=valid_until,
        note=body.reason,
    )
    db.add(entitlement)

    record_audit(
        db,
        "entitlement.granted",
        actor_admin_id=admin.id,
        target_type="user",
        target_id=user.id,
        details={
            "plan_id": plan.id,
            "days": body.days,
            "reason": body.reason,
            "actor_label": f"{admin.email} ({admin.role.value})",
        },
    )
    await db.commit()


async def revoke_entitlement(
    db: AsyncSession,
    body: RevokeEntitlementIn,
    admin: AdminUser,
) -> None:
    """Revokes active paid plan entitlements for a student."""
    now = datetime.now(UTC)
    await db.execute(
        update(Entitlement)
        .where(
            Entitlement.user_id == body.user_id,
            Entitlement.revoked_at.is_(None),
            Entitlement.valid_until > now,
        )
        .values(revoked_at=now)
    )

    record_audit(
        db,
        "entitlement.revoked",
        actor_admin_id=admin.id,
        target_type="user",
        target_id=body.user_id,
        details={
            "reason": body.reason,
            "actor_label": f"{admin.email} ({admin.role.value})",
        },
    )
    await db.commit()


async def list_audit_logs(
    db: AsyncSession,
    target_type: str | None = None,
    limit: int = 50,
) -> list[AuditLogOut]:
    """Lists audit logs for administrative review."""
    query = select(AuditLog)
    if target_type:
        query = query.where(AuditLog.target_type == target_type)

    query = query.order_by(AuditLog.created_at.desc()).limit(limit)
    rows = list((await db.scalars(query)).all())

    return [
        AuditLogOut(
            id=r.id,
            action=r.action,
            actor_user_id=r.actor_user_id,
            actor_admin_id=r.actor_admin_id,
            target_type=r.target_type,
            target_id=r.target_id,
            details=r.details or {},
            created_at=r.created_at,
        )
        for r in rows
    ]


async def id_check_queue(db: AsyncSession, urls: MediaUrls, limit: int) -> list[IdCheckReviewOut]:
    """Cards waiting for an operator, with the photograph to look at.

    This is the only place the image is ever returned, and only while the
    decision is outstanding: deciding deletes it.
    """
    checks = await idcheck.pending(db, limit)
    if not checks:
        return []
    assets = {
        asset.id: asset
        for asset in (
            await db.scalars(
                select(MediaAsset).where(
                    MediaAsset.id.in_([c.media_asset_id for c in checks if c.media_asset_id])
                )
            )
        ).all()
    }
    photos = {photo.id: photo.url for photo in await urls.photos(list(assets.values()))}
    profiles = {
        profile.user_id: profile
        for profile in (
            await db.scalars(
                select(Profile).where(Profile.user_id.in_([c.user_id for c in checks]))
            )
        ).all()
    }
    colleges = {
        row.user_id: row.name
        for row in (
            await db.execute(
                select(CollegeMembership.user_id, College.name)
                .join(College, College.id == CollegeMembership.college_id)
                .where(CollegeMembership.user_id.in_([c.user_id for c in checks]))
            )
        ).all()
    }
    return [
        IdCheckReviewOut(
            id=check.id,
            user_id=check.user_id,
            kind=check.kind,
            photo_url=photos.get(check.media_asset_id) if check.media_asset_id else None,
            college_name=colleges.get(check.user_id),
            student_name=profiles[check.user_id].name if check.user_id in profiles else None,
            submitted_at=check.created_at,
        )
        for check in checks
    ]
