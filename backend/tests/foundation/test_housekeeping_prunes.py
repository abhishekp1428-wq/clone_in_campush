"""What is only kept for a while, and the ID card nobody decided.

Nothing pruned ``user_sessions``, ``otp_challenges`` (an address and a hashed
network for every code ever sent) or notifications, and an ID card nobody
looked at stayed in storage for ever. Each job is run here as the housekeeper
runs it.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.db.enums import IdCardKind, IdCheckStatus, NotificationKind
from app.db.models import CollegeVerification, IdCardCheck, Notification, OtpChallenge, UserSession
from app.infra.storage import ObjectStorage
from app.modules.auth.otp import prune_challenges
from app.modules.auth.sessions import prune_sessions
from app.modules.idcheck import service as idcheck
from app.modules.notifications.service import prune as prune_notifications
from tests.auth.conftest import AuthHarness
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration

LONG_AGO = timedelta(days=200)


async def _count(auth: AuthHarness, model: type) -> int:
    auth.db.expire_all()
    return int(await auth.db.scalar(select(func.count()).select_from(model)) or 0)


async def test_sessions_that_ended_a_month_ago_are_deleted(auth: AuthHarness) -> None:
    for _ in range(3):
        auth.client.cookies.clear()
        await auth.sign_in(f"s-{uuid.uuid4().hex[:8]}@example.edu")
    rows = (await auth.db.scalars(select(UserSession.id).order_by(UserSession.created_at))).all()
    now = datetime.now(UTC)
    await auth.db.execute(
        update(UserSession).where(UserSession.id == rows[0]).values(revoked_at=now - LONG_AGO)
    )
    await auth.db.execute(
        update(UserSession).where(UserSession.id == rows[1]).values(expires_at=now - LONG_AGO)
    )
    await auth.db.commit()

    assert await prune_sessions(auth.db) == 2
    assert await _count(auth, UserSession) == 1  # the live one stays


async def test_old_sign_in_codes_go_but_the_one_an_address_was_proved_with_stays(
    auth: AuthHarness,
) -> None:
    email = f"s-{uuid.uuid4().hex[:8]}@example.edu"
    await auth.sign_in(email)  # its challenge proved the address
    await auth.start(email)  # a later code, never used
    await auth.db.execute(
        update(OtpChallenge).values(expires_at=datetime.now(UTC) - timedelta(days=8))
    )
    await auth.db.commit()

    assert await prune_challenges(auth.db) == 1
    kept = await auth.db.scalar(select(OtpChallenge.id))
    proof = await auth.db.scalar(select(CollegeVerification.otp_challenge_id))
    assert kept == proof


async def test_old_notifications_are_deleted(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    user_id = uuid.UUID(student["user"]["id"])
    now = datetime.now(UTC)
    for days, read in ((91, True), (100, False), (181, False), (10, True)):
        auth.db.add(
            Notification(
                user_id=user_id,
                kind=NotificationKind.LIKE,
                source_id=f"week-{days}",
                title="Someone likes you",
                body="They're waiting in Matches.",
                read_at=now if read else None,
                created_at=now - timedelta(days=days),
            )
        )
    await auth.db.commit()

    assert await prune_notifications(auth.db) == 2  # read at 91 days, unread at 181
    left = (await auth.db.scalars(select(Notification.source_id))).all()
    assert sorted(left) == ["week-10", "week-100"]


async def test_an_id_card_nobody_decided_is_let_go_after_thirty_days(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    check = IdCardCheck(
        user_id=uuid.UUID(student["user"]["id"]),
        kind=IdCardKind.COLLEGE_ID,
        status=IdCheckStatus.PENDING,
        created_at=datetime.now(UTC) - timedelta(days=31),
    )
    auth.db.add(check)
    await auth.db.commit()
    check_id = check.id
    storage = ObjectStorage(auth.app.state.settings)

    assert await idcheck.expire_stale(auth.db, storage) == 1
    auth.db.expire_all()
    expired = await auth.db.get(IdCardCheck, check_id)
    assert expired is not None
    assert expired.status is IdCheckStatus.REJECTED
    assert expired.reason == idcheck.EXPIRED_REASON
    assert await idcheck.expire_stale(auth.db, storage) == 0


async def test_an_approved_id_card_says_so_with_its_bonus(auth: AuthHarness) -> None:
    """C3: invites and streaks announce their bonus swaps; the ID card's arrived silently."""
    student = await verified_student(auth)
    user_id = uuid.UUID(student["user"]["id"])
    check = IdCardCheck(user_id=user_id, kind=IdCardKind.COLLEGE_ID, status=IdCheckStatus.PENDING)
    auth.db.add(check)
    await auth.db.commit()

    await idcheck.decide(
        auth.db,
        ObjectStorage(auth.app.state.settings),
        check.id,
        approve=True,
        reason="",
        admin_id=None,
    )
    note = await auth.db.scalar(
        select(Notification).where(
            Notification.user_id == user_id, Notification.kind == NotificationKind.BONUS
        )
    )
    assert note is not None
    assert note.source_id == "id-verified"
    assert note.title == "+2 bonus swaps"
