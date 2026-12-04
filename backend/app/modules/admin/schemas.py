"""Admin and moderation console DTOs (Phase 20, AD1 to AD8)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import (
    AdminRole,
    CaseStatus,
    ModerationActionKind,
    ReportReason,
    ReportSubject,
    UserStatus,
)


class AdminLoginIn(ApiModel):
    email: str
    code: str


class AdminLoginOut(ApiModel):
    """The session itself travels only as the HttpOnly cookie: a token in the
    body would be readable by any script on the page, and the console never
    needs it."""

    email: str
    role: AdminRole
    expires_at: datetime


class AdminMeOut(ApiModel):
    id: uuid.UUID
    email: str
    role: AdminRole


class ReportDetailOut(ApiModel):
    id: uuid.UUID
    reporter_id: uuid.UUID
    reason: ReportReason
    detail: str | None
    created_at: datetime


class CaseSummaryOut(ApiModel):
    id: uuid.UUID
    subject_type: ReportSubject
    subject_id: uuid.UUID
    subject_user_id: uuid.UUID | None
    status: CaseStatus
    report_count: int
    resolution: ModerationActionKind | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class CaseDetailOut(ApiModel):
    case: CaseSummaryOut
    reports: list[ReportDetailOut]
    held_content: dict[str, Any]


class CaseActionIn(ApiModel):
    action: ModerationActionKind
    reason: str = Field(min_length=3, max_length=500)
    content_ref: str | None = Field(default=None, max_length=80)


class ContentRemoveIn(ApiModel):
    subject_type: Literal["photo", "message", "post"]
    subject_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class GrantEntitlementIn(ApiModel):
    user_id: uuid.UUID
    plan_id: str
    days: int = Field(default=7, ge=1, le=365)
    reason: str = Field(min_length=3, max_length=500)


class RevokeEntitlementIn(ApiModel):
    user_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)
    # Operator grants only, unless asked: a plan the student paid for is
    # normally ended by refunding it at Razorpay, which revokes it by itself.
    include_paid: bool = False


class UserSummaryOut(ApiModel):
    user_id: uuid.UUID
    email: str
    status: UserStatus
    human_verified: bool
    id_verified: bool
    college_name: str | None
    created_at: datetime
    reports_against_count: int


class UserActionIn(ApiModel):
    action: Literal["suspend", "ban", "restore"]
    reason: str = Field(min_length=3, max_length=500)


class AuditLogOut(ApiModel):
    id: uuid.UUID
    action: str
    # A student acted, or an operator did: the two live in different tables.
    actor_user_id: uuid.UUID | None
    actor_admin_id: uuid.UUID | None = None
    target_type: str | None
    target_id: uuid.UUID | None
    details: dict[str, Any]
    created_at: datetime
