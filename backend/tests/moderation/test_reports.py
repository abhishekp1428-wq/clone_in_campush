"""Reports about people and Duos, and the cases they open."""

from __future__ import annotations

import uuid

from sqlalchemy import select

from app.db.enums import CaseStatus, ModerationActionKind, ReportSubject
from app.db.models import AuditLog, ModerationCase, Report
from app.infra.storage import ObjectStorage
from app.modules.moderation.actions import act_on_case
from tests.auth.conftest import AuthHarness
from tests.duos.conftest import as_member, get_duo, matched_pair, new_member
from tests.moderation.conftest import OPERATOR, report


async def _cases(auth: AuthHarness) -> list[ModerationCase]:
    auth.db.expire_all()
    return list((await auth.db.scalars(select(ModerationCase).order_by(ModerationCase.id))).all())


async def test_reports_about_one_person_share_a_case(auth: AuthHarness) -> None:
    reported = await new_member(auth)
    first, second = await new_member(auth), await new_member(auth)
    for reporter in (first, second, first):  # the repeat changes nothing
        as_member(auth, reporter)
        response = await report(auth, "profile", reported.student.public_id)
        assert response.status_code == 204, response.text
    (case,) = await _cases(auth)
    assert case.subject_type is ReportSubject.PROFILE
    assert case.subject_user_id == reported.student.user_id
    assert case.report_count == 2
    assert case.status is CaseStatus.OPEN
    reports = (await auth.db.scalars(select(Report))).all()
    assert len(reports) == 2
    assert {r.case_id for r in reports} == {case.id}


async def test_a_closed_case_stays_closed_and_a_new_report_opens_another(
    auth: AuthHarness,
) -> None:
    reported = await new_member(auth)
    first, second = await new_member(auth), await new_member(auth)
    as_member(auth, first)
    await report(auth, "profile", reported.student.public_id)
    (case,) = await _cases(auth)
    case_id = case.id
    await act_on_case(
        auth.db,
        ObjectStorage(auth.app.state.settings),
        case_id=case_id,
        action=ModerationActionKind.DISMISS,
        reason="Nothing against the guidelines.",
        operator=OPERATOR,
    )
    as_member(auth, second)
    await report(auth, "profile", reported.student.public_id)
    closed, fresh = await _cases(auth)
    assert closed.status is CaseStatus.CLOSED
    assert fresh.status is CaseStatus.OPEN
    assert fresh.report_count == 1


async def test_a_duo_can_be_reported_by_its_members_only(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    as_member(auth, outsider)
    refused = await report(auth, "duo", pair.duo_id)
    assert refused.status_code == 404
    assert (await report(auth, "duo", str(uuid.uuid4()))).status_code == 404

    as_member(auth, pair.a)
    detail = "Kept sending messages after I asked them to stop."
    response = await report(auth, "duo", pair.duo_id, detail=detail)
    assert response.status_code == 204
    (case,) = await _cases(auth)
    assert case.subject_type is ReportSubject.DUO
    assert case.subject_id == uuid.UUID(pair.duo_id)
    assert case.subject_user_id == pair.b.student.user_id  # about the other person
    # Reporting isn't blocking: the Duo carries on for both.
    assert (await get_duo(auth, pair.duo_id)).status_code == 200
    audit = (
        await auth.db.scalars(select(AuditLog).where(AuditLog.action == "safety.reported"))
    ).all()
    assert [(row.target_type, row.details) for row in audit] == [("duo", {"reason": "harassment"})]
    assert detail not in str([row.details for row in audit])  # what they wrote is for moderators


async def test_an_ended_duo_can_still_be_reported(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")
    assert (await report(auth, "duo", pair.duo_id)).status_code == 204
