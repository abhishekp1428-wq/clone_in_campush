"""Unit tests for Phase 20 Admin Console security and roles."""

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.core.errors import AppError
from app.db.enums import AdminRole, ModerationActionKind
from app.db.models.admin import AdminSession, AdminUser
from app.modules.admin.deps import (
    ADMIN_SESSION_IDLE_MINUTES,
    require_admin_role,
)
from app.modules.admin.schemas import (
    AdminLoginIn,
    CaseActionIn,
    ContentRemoveIn,
    GrantEntitlementIn,
    UserActionIn,
)


def test_admin_role_authorization_check() -> None:
    admin = AdminUser(
        id=uuid.uuid4(),
        email="root@campuscrush.test",
        role=AdminRole.ADMIN,
        totp_secret="abc",
        is_active=True,
    )
    mod = AdminUser(
        id=uuid.uuid4(),
        email="mod@campuscrush.test",
        role=AdminRole.MODERATOR,
        totp_secret="abc",
        is_active=True,
    )
    support = AdminUser(
        id=uuid.uuid4(),
        email="support@campuscrush.test",
        role=AdminRole.SUPPORT,
        totp_secret="abc",
        is_active=True,
    )

    admin_checker = require_admin_role(AdminRole.ADMIN)
    mod_checker = require_admin_role(AdminRole.ADMIN, AdminRole.MODERATOR)
    support_checker = require_admin_role(
        AdminRole.ADMIN, AdminRole.MODERATOR, AdminRole.SUPPORT
    )

    # Admin passes all
    assert admin_checker(admin) == admin
    assert mod_checker(admin) == admin
    assert support_checker(admin) == admin

    # Moderator passes mod and support checks, fails admin check
    assert mod_checker(mod) == mod
    assert support_checker(mod) == mod
    with pytest.raises(AppError) as exc:
        admin_checker(mod)
    assert exc.value.status == 403
    assert exc.value.code == "insufficient_permissions"

    # Support passes only support check
    assert support_checker(support) == support
    with pytest.raises(AppError) as exc:
        mod_checker(support)
    assert exc.value.status == 403

    with pytest.raises(AppError) as exc:
        admin_checker(support)
    assert exc.value.status == 403


def test_admin_login_validation() -> None:
    req = AdminLoginIn(email="admin@campuscrush.test", code="123456")
    assert req.email == "admin@campuscrush.test"
    assert req.code == "123456"


def test_admin_case_action_in_validation() -> None:
    req = CaseActionIn(
        action=ModerationActionKind.SUSPEND,
        reason="User violated community guidelines repeatedly.",
    )
    assert req.action == ModerationActionKind.SUSPEND
    assert req.reason is not None

    # Empty reason or too short
    with pytest.raises(ValidationError):
        CaseActionIn(
            action=ModerationActionKind.BAN,
            reason="x",
        )

    # Reason too long (> 500 chars)
    with pytest.raises(ValidationError):
        CaseActionIn(
            action=ModerationActionKind.BAN,
            reason="x" * 501,
        )


def test_admin_content_remove_in_validation() -> None:
    target_id = uuid.uuid4()
    req = ContentRemoveIn(
        subject_type="confession",
        subject_id=target_id,
        reason="Doxxing attempt in confession",
    )
    assert req.subject_type == "confession"
    assert req.subject_id == target_id

    # Invalid subject_type
    with pytest.raises(ValidationError):
        ContentRemoveIn(
            subject_type="invalid_type",  # type: ignore[arg-type]
            subject_id=target_id,
            reason="Invalid subject",
        )


def test_admin_grant_entitlement_validation() -> None:
    target_id = uuid.uuid4()
    req = GrantEntitlementIn(
        user_id=target_id,
        plan_id="plus",
        days=30,
        reason="Compensation for service disruption",
    )
    assert req.days == 30

    # Days must be between 1 and 365
    invalid_days = int("400")
    with pytest.raises(ValidationError):
        GrantEntitlementIn(
            user_id=target_id,
            plan_id="plus",
            days=invalid_days,
            reason="Too many days",
        )


def test_admin_user_action_validation() -> None:
    req = UserActionIn(
        action="ban",
        reason="Severe platform abuse",
    )
    assert req.action == "ban"

    with pytest.raises(ValidationError):
        UserActionIn(
            action="destroy",  # type: ignore[arg-type]
            reason="Not a valid action",
        )


def test_admin_session_token_hashing_and_expiry() -> None:
    raw_token = "cc_adm_sample_random_session_secret_key_12345"
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=ADMIN_SESSION_IDLE_MINUTES)

    session = AdminSession(
        admin_id=uuid.uuid4(),
        token_hash=token_hash,
        expires_at=expires_at,
        last_seen_at=now,
    )

    assert session.token_hash == token_hash
    assert session.expires_at > now
    assert (session.expires_at - session.last_seen_at).total_seconds() == 30 * 60
