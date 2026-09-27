"""Operator decisions: on cases and on accounts. Every one is kept, with its reason."""

from __future__ import annotations

import argparse
import uuid

import pytest
from sqlalchemy import select

from app.cli import _parser
from app.db.enums import (
    CaseStatus,
    MediaStatus,
    ModerationActionKind,
    ReportStatus,
    UserStatus,
)
from app.db.models import (
    AuditLog,
    MediaAsset,
    ModerationAction,
    ModerationCase,
    OutboxEvent,
    ProfilePhoto,
    Report,
    User,
)
from app.infra.storage import ObjectStorage
from app.modules.moderation import admin
from app.modules.moderation.actions import (
    ModerationError,
    Operator,
    act_on_account,
    act_on_case,
)
from tests.auth.conftest import AuthHarness
from tests.duos.conftest import Member, as_member, new_member
from tests.moderation.conftest import OPERATOR, report


async def _reported(auth: AuthHarness) -> tuple[Member, uuid.UUID]:
    reported, reporter = await new_member(auth), await new_member(auth)
    as_member(auth, reporter)
    response = await report(auth, "profile", reported.student.public_id, detail="Rude to me.")
    assert response.status_code == 204
    case_id = await auth.db.scalar(select(ModerationCase.id))
    assert case_id is not None
    return reported, case_id


def _storage(auth: AuthHarness) -> ObjectStorage:
    return ObjectStorage(auth.app.state.settings)


async def _act(
    auth: AuthHarness,
    case: uuid.UUID,
    action: ModerationActionKind,
    content: str | None = None,
) -> str:
    decision = await act_on_case(
        auth.db,
        _storage(auth),
        case_id=case,
        action=action,
        reason="Checked the report against the guidelines.",
        operator=OPERATOR,
        content_ref=content,
    )
    return decision.summary


async def test_every_decision_is_kept_with_its_operator_and_reason(auth: AuthHarness) -> None:
    reported, case = await _reported(auth)
    await _act(auth, case, ModerationActionKind.WARN)
    auth.db.expire_all()
    (action,) = (await auth.db.scalars(select(ModerationAction))).all()
    assert action.action is ModerationActionKind.WARN
    assert action.case_id == case
    assert action.target_user_id == reported.student.user_id
    assert action.actor_label == "test operator"
    assert action.reason == "Checked the report against the guidelines."
    audit = await auth.db.scalar(select(AuditLog).where(AuditLog.action == "moderation.warn"))
    assert audit is not None
    assert audit.details == {"operator": "test operator", "case": str(case)}
    closed = await auth.db.get(ModerationCase, case)
    assert closed is not None
    assert closed.status is CaseStatus.CLOSED
    assert closed.resolution is ModerationActionKind.WARN
    assert {r.status for r in (await auth.db.scalars(select(Report))).all()} == {
        ReportStatus.ACTIONED
    }
    # The warning reaches the student through the outbox (notifications, Phase 18).
    warned = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "moderation.warned")
    )
    assert warned == {"userId": str(reported.student.user_id), "actionId": str(action.id)}

    with pytest.raises(ModerationError, match="already closed"):
        await _act(auth, case, ModerationActionKind.DISMISS)


async def test_dismissing_changes_nothing_for_anyone(auth: AuthHarness) -> None:
    reported, case = await _reported(auth)
    await _act(auth, case, ModerationActionKind.DISMISS)
    auth.db.expire_all()
    user = await auth.db.get(User, reported.student.user_id)
    assert user is not None
    assert user.status is UserStatus.ACTIVE
    assert {r.status for r in (await auth.db.scalars(select(Report))).all()} == {
        ReportStatus.DISMISSED
    }


async def test_removing_a_photo_takes_it_off_the_profile_and_out_of_storage(
    auth: AuthHarness,
) -> None:
    reported, case = await _reported(auth)
    photos = (
        await auth.db.scalars(
            select(ProfilePhoto.media_asset_id)
            .where(ProfilePhoto.user_id == reported.student.user_id)
            .order_by(ProfilePhoto.position)
        )
    ).all()
    assert len(photos) == 2
    shown = await admin.show_case(auth.db, case_id=case)
    assert f"photo:{photos[1]}" in shown
    assert "Rude to me." in shown

    other = await new_member(auth)
    foreign = await auth.db.scalar(
        select(ProfilePhoto.media_asset_id).where(ProfilePhoto.user_id == other.student.user_id)
    )
    with pytest.raises(ModerationError, match="isn't the reported student's"):
        await _act(auth, case, ModerationActionKind.REMOVE_CONTENT, f"photo:{foreign}")
    with pytest.raises(ModerationError, match="photo:<photo id>"):
        await _act(auth, case, ModerationActionKind.REMOVE_CONTENT, "message:1")

    summary = await _act(auth, case, ModerationActionKind.REMOVE_CONTENT, f"photo:{photos[1]}")
    assert summary.endswith(f"removed photo:{photos[1]}")
    auth.db.expire_all()
    left = (
        await auth.db.scalars(
            select(ProfilePhoto.media_asset_id).where(
                ProfilePhoto.user_id == reported.student.user_id
            )
        )
    ).all()
    assert list(left) == [photos[0]]
    asset = await auth.db.get(MediaAsset, photos[1])
    assert asset is not None
    assert asset.status is MediaStatus.DELETED
    assert asset.purged_at is not None  # its objects are gone from the store
    as_member(auth, reported)  # the student's profile still works with one photo
    assert (await auth.client.get("/v1/profile/me")).status_code == 200


async def test_suspending_through_a_case_signs_them_out(auth: AuthHarness) -> None:
    reported, case = await _reported(auth)
    summary = await _act(auth, case, ModerationActionKind.SUSPEND)
    assert "suspended, 1 session(s) ended" in summary
    as_member(auth, reported)
    assert (await auth.client.get("/v1/me")).status_code == 401
    restricted = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "account.restricted")
    )
    assert restricted == {"userId": str(reported.student.user_id), "status": "suspended"}


async def test_operator_mistakes_are_refused(auth: AuthHarness) -> None:
    reported, case = await _reported(auth)
    for reason, operator in (("", OPERATOR), ("ok", OPERATOR), ("Clear reason.", Operator(""))):
        with pytest.raises(ModerationError):
            await act_on_case(
                auth.db,
                _storage(auth),
                case_id=case,
                action=ModerationActionKind.WARN,
                reason=reason,
                operator=operator,
            )
    with pytest.raises(ModerationError, match="no account"):
        await act_on_account(
            auth.db,
            email="nobody@example.edu",
            action=ModerationActionKind.SUSPEND,
            reason="Clear reason.",
            operator=OPERATOR,
        )
    with pytest.raises(ModerationError, match="isn't suspended or banned"):
        await act_on_account(
            auth.db,
            email=reported.email,
            action=ModerationActionKind.RESTORE,
            reason="Clear reason.",
            operator=OPERATOR,
        )
    assert (await auth.db.scalars(select(ModerationAction))).all() == []


async def test_the_queue_lists_open_cases(auth: AuthHarness) -> None:
    reported, case = await _reported(auth)
    listing = await admin.list_cases(auth.db, status=CaseStatus.OPEN, limit=50)
    assert str(case) in listing
    assert reported.email in listing
    assert "1 report(s)" in listing
    assert await admin.list_cases(auth.db, status=CaseStatus.CLOSED, limit=50) == (
        "no closed cases"
    )


def test_the_cli_takes_moderation_commands() -> None:
    parse = _parser().parse_args
    args: argparse.Namespace = parse(
        [
            "moderation",
            "act",
            "--case",
            "0192f7a2-0000-7000-8000-000000000001",
            "--action",
            "remove_content",
            "--reason",
            "Nudity in a profile photo.",
            "--operator",
            "Asha (T&S)",
            "--content",
            "photo:0192f7a2-0000-7000-8000-000000000002",
        ]
    )
    assert args.group == "moderation"
    assert args.action == "remove_content"
    assert parse(["moderation", "cases"]).status == "open"
    ban = parse(["moderation", "ban", "--email", "a@x.edu", "--reason", "r", "--operator", "o"])
    assert ban.command == "ban"
    with pytest.raises(SystemExit):
        parse(["moderation", "act", "--case", "not-a-uuid", "--action", "warn"])
    with pytest.raises(SystemExit):  # restoring is an account decision, not a case's
        parse(
            [
                "moderation",
                "act",
                "--case",
                "0192f7a2-0000-7000-8000-000000000001",
                "--action",
                "restore",
                "--reason",
                "r",
                "--operator",
                "o",
            ]
        )
