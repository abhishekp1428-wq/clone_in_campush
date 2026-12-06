"""HTTP endpoints for the Admin & Moderation Console (Phase 20, AD1 to AD8).

Mounted under ``/v1/admin``. Strictly rejects student sessions, and like every
student router refuses a write that doesn't come from the app's own origin:
these are the most powerful routes in the API, and SameSite cookies and the
password gate in front of them are not reasons to go without the check.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.crypto import FieldCipher
from app.core.deps import SessionDep, SettingsDep, get_field_cipher
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.db.enums import CaseStatus, ReportSubject
from app.modules.admin import service
from app.modules.admin.deps import (
    ADMIN_SESSION_COOKIE,
    ADMIN_SESSION_IDLE_MINUTES,
    CurrentAdminDep,
    RequireAdminOnly,
    RequireModerator,
    RequireSupportOrAbove,
    SignedInAdminDep,
)
from app.modules.admin.schemas import (
    AdminLoginIn,
    AdminLoginOut,
    AdminMeOut,
    AuditLogOut,
    CaseActionIn,
    CaseDetailOut,
    CaseSummaryOut,
    ContentRemoveIn,
    GrantEntitlementIn,
    RevokeEntitlementIn,
    UserActionIn,
    UserSummaryOut,
)
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.idcheck.schemas import StudentRecordOut
from app.modules.media.deps import MediaUrlsDep, StorageDep
from app.modules.payments import console as payments_console
from app.modules.payments.schemas import AdminPaymentOut, AdminRefundIn

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.post(
    "/auth/login",
    response_model=AdminLoginOut,
    summary="Sign in to admin console with email and code (D11)",
)
async def admin_login(
    body: AdminLoginIn,
    db: SessionDep,
    response: Response,
    settings: SettingsDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
) -> AdminLoginOut:
    out, token = await service.login_admin(
        db, body, limiter, settings.auth_secret.get_secret_value(), ip_hash
    )
    # This cookie opens the console, so it follows the same rules as a
    # student's session: Secure wherever the site is served over TLS, and an
    # expiry that matches the idle timeout rather than lasting the browser's
    # lifetime.
    response.set_cookie(
        key=ADMIN_SESSION_COOKIE,
        value=token,
        max_age=ADMIN_SESSION_IDLE_MINUTES * 60,
        httponly=True,
        secure=settings.effective_session_cookie_secure,
        samesite="lax",
        path="/",
    )
    return out


@router.post(
    "/auth/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out of admin console",
)
async def admin_logout(
    signed_in: SignedInAdminDep,
    db: SessionDep,
    response: Response,
    settings: SettingsDep,
) -> None:
    await service.logout_admin(db, signed_in.admin, signed_in.session)
    response.delete_cookie(
        key=ADMIN_SESSION_COOKIE,
        path="/",
        httponly=True,
        secure=settings.effective_session_cookie_secure,
        samesite="lax",
    )


@router.get(
    "/me",
    response_model=AdminMeOut,
    summary="Get current admin user profile and role",
)
async def admin_me(
    admin: CurrentAdminDep,
) -> AdminMeOut:
    return AdminMeOut(id=admin.id, email=admin.email, role=admin.role)


@router.get(
    "/cases",
    response_model=list[CaseSummaryOut],
    summary="List moderation cases (AD1)",
)
async def list_cases(
    admin: RequireModerator,
    db: SessionDep,
    status_filter: CaseStatus | None = Query(default=None, alias="status"),
    subject_type_filter: ReportSubject | None = Query(default=None, alias="subjectType"),
    limit: int = Query(default=50, ge=1, le=100),
) -> list[CaseSummaryOut]:
    return await service.list_cases(
        db, status_filter=status_filter, subject_type_filter=subject_type_filter, limit=limit
    )


@router.get(
    "/cases/{case_id}",
    response_model=CaseDetailOut,
    summary="View moderation case detail and held content (AD2)",
)
async def get_case(
    case_id: uuid.UUID,
    admin: RequireModerator,
    db: SessionDep,
    urls: MediaUrlsDep,
    field_cipher: FieldCipher = Depends(get_field_cipher),
) -> CaseDetailOut:
    return await service.get_case_detail(db, case_id, admin, field_cipher, urls)


@router.post(
    "/cases/{case_id}/action",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Apply moderation decision to a case (AD3)",
)
async def act_on_case(
    case_id: uuid.UUID,
    body: CaseActionIn,
    admin: RequireModerator,
    db: SessionDep,
    storage: StorageDep,
) -> None:
    await service.act_on_case(db, storage, case_id, body, admin)


@router.post(
    "/content/remove",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Direct content removal (AD4)",
)
async def remove_content(
    body: ContentRemoveIn,
    admin: RequireModerator,
    db: SessionDep,
    storage: StorageDep,
) -> None:
    await service.remove_content(db, storage, body, admin)


@router.get(
    "/users/{user_id}",
    response_model=UserSummaryOut,
    summary="Privacy-safe student summary (AD5)",
)
async def get_user(
    user_id: uuid.UUID,
    admin: RequireSupportOrAbove,
    db: SessionDep,
) -> UserSummaryOut:
    return await service.get_user_summary(db, user_id)


@router.post(
    "/users/{user_id}/action",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Suspend, ban, or restore student account",
)
async def user_action(
    user_id: uuid.UUID,
    body: UserActionIn,
    admin: RequireModerator,
    db: SessionDep,
) -> None:
    await service.user_action(db, user_id, body, admin)


@router.post(
    "/entitlements/grant",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Operator grant of paid plan entitlement",
)
async def grant_entitlement(
    body: GrantEntitlementIn,
    admin: RequireAdminOnly,
    db: SessionDep,
) -> None:
    await service.grant_entitlement(db, body, admin)


@router.post(
    "/entitlements/revoke",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke active paid plan entitlements",
)
async def revoke_entitlement(
    body: RevokeEntitlementIn,
    admin: RequireAdminOnly,
    db: SessionDep,
) -> None:
    await service.revoke_entitlement(db, body, admin)


@router.get(
    "/audit-logs",
    response_model=list[AuditLogOut],
    summary="View system audit logs (AD6)",
)
async def list_audit_logs(
    admin: RequireAdminOnly,
    db: SessionDep,
    target_type: str | None = Query(default=None, alias="targetType"),
    limit: int = Query(default=50, ge=1, le=100),
) -> list[AuditLogOut]:
    return await service.list_audit_logs(db, target_type=target_type, limit=limit)


@router.get(
    "/users/{user_id}/payments",
    response_model=list[AdminPaymentOut],
    summary="A student's payments and any refunds (every operator role)",
)
async def user_payments(
    user_id: uuid.UUID, admin: RequireSupportOrAbove, db: SessionDep
) -> list[AdminPaymentOut]:
    return await payments_console.payments_of(db, user_id)


@router.post(
    "/payments/{order_id}/refund",
    response_model=list[AdminPaymentOut],
    summary="Refund a paid order in full and end what it bought (owner only, logged)",
)
async def refund_payment(
    order_id: uuid.UUID,
    body: AdminRefundIn,
    admin: RequireAdminOnly,
    db: SessionDep,
    settings: SettingsDep,
    request: Request,
) -> list[AdminPaymentOut]:
    return await payments_console.refund(
        db, request.app.state.payment_gateway, settings, order_id, admin.id, body.reason
    )


@router.get(
    "/users/{user_id}/student-record",
    response_model=StudentRecordOut,
    summary="What a student's approved college ID or library card says (owner only, logged)",
)
async def student_record(
    user_id: uuid.UUID,
    admin: RequireAdminOnly,
    db: SessionDep,
    request: Request,
) -> StudentRecordOut:
    return await service.student_record(db, request.app.state.field_cipher, user_id, admin)
