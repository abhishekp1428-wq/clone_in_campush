"""The console, end to end: real students, real reports, an operator signed in
through the login route, and every decision made over HTTP.

The console used to have its own hand-written moderation beside
``moderation.actions``, and every case decision failed (A1). Its bans left Duos
open (A5), "remove photo" removed nothing (ADMIN-003), a case's "remove
content" only knew posts (ADMIN-004), and a removed message stayed on screen
(ADMIN-005). These tests drive the console the way an operator does, so a
decision is proved by what happens to the students, not by a 204.
"""

from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select, update

from app.db.enums import (
    AdminRole,
    CaseStatus,
    EntitlementSource,
    MatchStatus,
    MediaStatus,
    UserStatus,
)
from app.db.models import (
    AuditLog,
    CampusPost,
    DuoMessage,
    Entitlement,
    Match,
    MediaAsset,
    ModerationAction,
    ModerationCase,
    OutboxEvent,
    ProfilePhoto,
    User,
    UserSession,
)
from app.db.models.admin import AdminSession, AdminUser
from app.modules.admin import totp
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.campus.conftest import post_photo, report_post
from tests.chat.conftest import client_of, sent
from tests.duos.conftest import Member, as_member, matched_pair, new_member
from tests.moderation.conftest import report

pytestmark = pytest.mark.integration

REASON = "Checked the report against the guidelines."


async def _operator(
    harness: AuthHarness, role: AdminRole = AdminRole.MODERATOR, email: str | None = None
) -> tuple[AdminUser, httpx.Cookies]:
    """An enrolled operator signed in through the real login route; their cookie jar."""
    secret = totp.generate_secret()
    admin = AdminUser(
        email=email or f"ops-{uuid.uuid4().hex[:6]}@campuscrush.test", role=role, totp_secret=secret
    )
    harness.db.add(admin)
    await harness.db.commit()
    harness.client.cookies = httpx.Cookies()
    response = await harness.client.post(
        "/v1/admin/auth/login",
        json={"email": admin.email, "code": totp.code_at(secret, totp.current_step(time.time()))},
    )
    assert response.status_code == 200, response.text
    return admin, httpx.Cookies(harness.client.cookies)


def _as_operator(harness: AuthHarness, jar: httpx.Cookies) -> None:
    harness.client.cookies = httpx.Cookies(jar)


async def _profile_case(harness: AuthHarness) -> tuple[Member, uuid.UUID]:
    reported, reporter = await new_member(harness), await new_member(harness)
    as_member(harness, reporter)
    assert (await report(harness, "profile", reported.student.public_id)).status_code == 204
    case_id = await harness.db.scalar(
        select(ModerationCase.id).where(
            ModerationCase.subject_user_id == reported.student.user_id,
            ModerationCase.status == CaseStatus.OPEN,
        )
    )
    assert case_id is not None
    return reported, case_id


async def _decide(
    harness: AuthHarness, case_id: uuid.UUID, action: str, content_ref: str | None = None
) -> httpx.Response:
    return await harness.client.post(
        f"/v1/admin/cases/{case_id}/action",
        json={"action": action, "reason": REASON, "contentRef": content_ref},
    )


# --- deciding a case ---------------------------------------------------------------------------


async def test_a_case_decision_from_the_console_is_kept_and_closes_the_case(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """A1: every decision used to answer 500."""
    reported, case_id = await _profile_case(auth)
    admin, jar = await _operator(auth)
    admin_id, admin_email = admin.id, admin.email
    _as_operator(auth, jar)

    response = await _decide(auth, case_id, "warn")
    assert response.status_code == 204, response.text

    auth.db.expire_all()
    case = await auth.db.get(ModerationCase, case_id)
    assert case is not None
    assert case.status is CaseStatus.CLOSED
    action = await auth.db.scalar(
        select(ModerationAction).where(ModerationAction.case_id == case_id)
    )
    assert action is not None
    assert action.actor_admin_id == admin_id
    assert action.actor_user_id is None
    assert action.actor_label == f"{admin_email} (moderator)"
    audit = await auth.db.scalar(select(AuditLog).where(AuditLog.action == "moderation.warn"))
    assert audit is not None
    assert audit.actor_admin_id == admin_id
    warned = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "moderation.warned")
    )
    assert warned is not None
    assert warned["userId"] == str(reported.student.user_id)


async def test_a_closed_case_is_not_decided_twice(auth: AuthHarness) -> None:  # noqa: F811
    _reported, case_id = await _profile_case(auth)
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)
    assert (await _decide(auth, case_id, "dismiss")).status_code == 204

    again = await _decide(auth, case_id, "ban")
    assert again.status_code == 409
    assert again.json()["code"] == "case_closed"
    assert len((await auth.db.scalars(select(ModerationAction))).all()) == 1


async def test_an_unknown_case_is_not_found(auth: AuthHarness) -> None:  # noqa: F811
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)
    response = await _decide(auth, uuid.uuid4(), "warn")
    assert response.status_code == 404
    assert response.json()["code"] == "case_not_found"


async def test_a_ban_from_the_console_ends_their_duos_and_signs_them_out(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """A5: a console ban used to leave every match active and every socket open."""
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    assert (await report(auth, "duo", pair.duo_id)).status_code == 204
    case_id = await auth.db.scalar(select(ModerationCase.id))
    assert case_id is not None
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    assert (await _decide(auth, case_id, "ban")).status_code == 204

    auth.db.expire_all()
    banned = await auth.db.get(User, pair.b.student.user_id)
    assert banned is not None
    assert banned.status is UserStatus.BANNED
    match = await auth.db.get(Match, uuid.UUID(pair.duo_id))
    assert match is not None
    assert match.status is MatchStatus.ENDED
    live = await auth.db.scalar(
        select(UserSession.id).where(
            UserSession.user_id == pair.b.student.user_id, UserSession.revoked_at.is_(None)
        )
    )
    assert live is None
    restricted = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "account.restricted")
    )
    assert restricted == {"userId": str(pair.b.student.user_id), "status": "banned"}


async def test_an_account_action_from_the_console_matches_the_cli(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """The account screen (not a case): suspend, then restore, then refuse a second restore."""
    pair = await matched_pair(auth)
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)
    user_id = pair.a.student.user_id

    suspended = await auth.client.post(
        f"/v1/admin/users/{user_id}/action", json={"action": "suspend", "reason": REASON}
    )
    assert suspended.status_code == 204, suspended.text
    restricted = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "account.restricted")
    )
    assert restricted == {"userId": str(user_id), "status": "suspended"}

    restored = await auth.client.post(
        f"/v1/admin/users/{user_id}/action", json={"action": "restore", "reason": REASON}
    )
    assert restored.status_code == 204
    again = await auth.client.post(
        f"/v1/admin/users/{user_id}/action", json={"action": "restore", "reason": REASON}
    )
    assert again.status_code == 409
    assert again.json()["code"] == "account_not_restricted"


# --- removing content --------------------------------------------------------------------------


async def test_removing_a_photo_from_the_console_removes_it(auth: AuthHarness) -> None:  # noqa: F811
    """ADMIN-003: it answered 204 and audited a removal that never happened."""
    member = await new_member(auth)
    photos = (
        await auth.db.scalars(
            select(ProfilePhoto.media_asset_id)
            .where(ProfilePhoto.user_id == member.student.user_id)
            .order_by(ProfilePhoto.position)
        )
    ).all()
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    removed = await auth.client.post(
        "/v1/admin/content/remove",
        json={"subjectType": "photo", "subjectId": str(photos[1]), "reason": REASON},
    )
    assert removed.status_code == 204, removed.text
    auth.db.expire_all()
    asset = await auth.db.get(MediaAsset, photos[1])
    assert asset is not None
    assert asset.status is MediaStatus.DELETED
    assert asset.purged_at is not None
    action = await auth.db.scalar(select(ModerationAction))
    assert action is not None
    assert action.content_ref == f"photo:{photos[1]}"
    assert action.target_user_id == member.student.user_id

    nothing = await auth.client.post(
        "/v1/admin/content/remove",
        json={"subjectType": "photo", "subjectId": str(uuid.uuid4()), "reason": REASON},
    )
    assert nothing.status_code == 404
    assert nothing.json()["code"] == "content_not_found"


async def test_a_message_case_removes_that_message_for_both_live(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """ADMIN-004 and ADMIN-005: a message case closed with the message still there,
    and a direct removal left it on the partner's open screen."""
    pair = await matched_pair(auth)
    async with client_of(auth, pair.b) as b:
        message = await sent(b, pair.duo_id, "Something nobody should be sent")
    as_member(auth, pair.a)
    assert (await report(auth, "message", message["id"])).status_code == 204
    case_id = await auth.db.scalar(select(ModerationCase.id))
    assert case_id is not None
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    # The case is about that one message, so it needs no naming.
    assert (await _decide(auth, case_id, "remove_content")).status_code == 204

    auth.db.expire_all()
    row = await auth.db.get(DuoMessage, uuid.UUID(message["id"]))
    assert row is not None
    assert row.removed_at is not None
    removed = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "message.removed")
    )
    assert removed == {"duoId": pair.duo_id, "messageId": message["id"]}


async def test_removing_a_message_directly_tells_open_chats(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as a:
        message = await sent(a, pair.duo_id, "Hello there")
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    response = await auth.client.post(
        "/v1/admin/content/remove",
        json={"subjectType": "message", "subjectId": message["id"], "reason": REASON},
    )
    assert response.status_code == 204, response.text
    removed = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "message.removed")
    )
    assert removed == {"duoId": pair.duo_id, "messageId": message["id"]}


async def test_a_profile_case_needs_the_photo_named_and_shows_them(
    auth: AuthHarness,  # noqa: F811
) -> None:
    reported, case_id = await _profile_case(auth)
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    detail = await auth.client.get(f"/v1/admin/cases/{case_id}")
    assert detail.status_code == 200
    shown = detail.json()["heldContent"]["photos"]
    assert len(shown) == 2
    assert all(photo["url"] for photo in shown)

    unnamed = await _decide(auth, case_id, "remove_content")
    assert unnamed.status_code == 422
    assert "photo:<photo id>" in unnamed.json()["title"]

    named = await _decide(auth, case_id, "remove_content", f"photo:{shown[0]['id']}")
    assert named.status_code == 204, named.text
    auth.db.expire_all()
    left = (
        await auth.db.scalars(
            select(ProfilePhoto.media_asset_id).where(
                ProfilePhoto.user_id == reported.student.user_id
            )
        )
    ).all()
    assert [str(asset) for asset in left] == [shown[1]["id"]]


async def test_a_post_case_takes_the_post_down_and_dismissing_one_brings_it_back(
    auth: AuthHarness,  # noqa: F811
) -> None:
    author = await new_member(auth)
    as_member(auth, author)
    post = await post_photo(auth)
    for _ in range(3):
        as_member(auth, await new_member(auth))
        assert (await report_post(auth, post["id"])).status_code == 204
    hidden = await auth.db.scalar(
        select(CampusPost.hidden_at).where(CampusPost.id == uuid.UUID(post["id"]))
    )
    assert hidden is not None
    case_id = await auth.db.scalar(select(ModerationCase.id))
    assert case_id is not None
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)

    # Three reports hid it before anyone looked; a moderator finding it fine is
    # the other half of that bargain.
    assert (await _decide(auth, case_id, "dismiss")).status_code == 204
    auth.db.expire_all()
    shown = await auth.db.scalar(
        select(CampusPost.hidden_at).where(CampusPost.id == uuid.UUID(post["id"]))
    )
    assert shown is None


# --- the console's own protections -------------------------------------------------------------


@pytest.mark.parametrize("origin", ["https://evil.example", None])
async def test_console_writes_need_the_apps_origin(
    auth: AuthHarness,  # noqa: F811
    origin: str | None,
) -> None:
    """SEC-036: a grant from any Origin, or none, used to answer 204."""
    member = await new_member(auth)
    _admin, jar = await _operator(auth, AdminRole.ADMIN)
    _as_operator(auth, jar)
    headers = dict(auth.client.headers)
    headers.pop("Origin", None)
    headers.pop("origin", None)
    if origin is not None:
        headers["Origin"] = origin
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=auth.app),
        base_url=str(auth.client.base_url),
        headers=headers,
        cookies=jar,
    ) as foreign:
        response = await foreign.post(
            "/v1/admin/entitlements/grant",
            json={
                "userId": str(member.student.user_id),
                "planId": "crush_plus_monthly",
                "days": 7,
                "reason": REASON,
            },
        )
    assert response.status_code == 403
    assert await auth.db.scalar(select(Entitlement.id)) is None


async def test_signing_out_ends_the_session_on_the_server(auth: AuthHarness) -> None:  # noqa: F811
    """SEC-022: logout used to delete only the cookie, and the token kept working."""
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)
    assert (await auth.client.post("/v1/admin/auth/logout")).status_code == 204
    assert await auth.db.scalar(select(AdminSession.id)) is None

    _as_operator(auth, jar)  # the copied cookie, replayed
    response = await auth.client.get("/v1/admin/me")
    assert response.status_code == 401
    assert response.json()["code"] == "admin_session_invalid"


async def test_a_busy_session_still_ends_after_eight_hours(auth: AuthHarness) -> None:  # noqa: F811
    _admin, jar = await _operator(auth)
    _as_operator(auth, jar)
    assert (await auth.client.get("/v1/admin/me")).status_code == 200
    started = datetime.now(UTC) - timedelta(hours=8, minutes=1)
    await auth.db.execute(update(AdminSession).values(created_at=started))
    await auth.db.commit()

    response = await auth.client.get("/v1/admin/me")
    assert response.status_code == 401


async def test_the_user_summary_names_the_college(auth: AuthHarness) -> None:  # noqa: F811
    member = await new_member(auth)
    _admin, jar = await _operator(auth, AdminRole.SUPPORT)
    _as_operator(auth, jar)
    response = await auth.client.get(f"/v1/admin/users/{member.student.user_id}")
    assert response.status_code == 200
    assert response.json()["collegeName"] == "Test College"


async def test_revoking_ends_operator_grants_and_keeps_paid_plans_unless_asked(
    auth: AuthHarness,  # noqa: F811
) -> None:
    member = await new_member(auth)
    now = datetime.now(UTC)
    paid = Entitlement(
        user_id=member.student.user_id,
        plan_id="crush_plus_monthly",
        source=EntitlementSource.SUBSCRIPTION,
        valid_from=now,
        valid_until=now + timedelta(days=30),
    )
    granted = Entitlement(
        user_id=member.student.user_id,
        plan_id="crush_weekly",
        source=EntitlementSource.ADMIN_GRANT,
        valid_from=now,
        valid_until=now + timedelta(days=7),
    )
    auth.db.add_all([paid, granted])
    await auth.db.commit()
    _admin, jar = await _operator(auth, AdminRole.ADMIN)
    _as_operator(auth, jar)
    body = {"userId": str(member.student.user_id), "reason": REASON}

    ids = {"paid": paid.id, "granted": granted.id}

    async def revoked(which: str) -> bool:
        auth.db.expire_all()
        row = await auth.db.get(Entitlement, ids[which])
        assert row is not None
        return row.revoked_at is not None

    assert (await auth.client.post("/v1/admin/entitlements/revoke", json=body)).status_code == 204
    assert await revoked("granted")
    assert not await revoked("paid")

    everything = {**body, "includePaid": True}
    assert (
        await auth.client.post("/v1/admin/entitlements/revoke", json=everything)
    ).status_code == 204
    assert await revoked("paid")
