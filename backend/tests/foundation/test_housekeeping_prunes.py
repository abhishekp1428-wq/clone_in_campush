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

from app.db.enums import NotificationKind
from app.db.models import CollegeVerification, Notification, OtpChallenge, UserSession
from app.modules.auth.otp import prune_challenges
from app.modules.auth.sessions import prune_sessions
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
