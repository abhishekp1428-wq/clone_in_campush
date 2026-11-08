"""Deleting an account: everything of the student's goes, payment records stay
unnamed, and the same email waits 30 days to join again."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import func, select, update

from app.db.enums import PaymentProvider, PaymentStatus
from app.db.models import (
    DeletedAccount,
    Like,
    MediaAsset,
    Profile,
    User,
    UserSession,
)
from app.db.models.payments import PaymentOrder
from app.modules.media.service import stored_keys
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import Student, act_as, like_directly, make_student


async def _delete(auth: AuthHarness, confirm: str = "DELETE") -> httpx.Response:
    return await auth.client.post("/v1/me/delete", json={"confirm": confirm})


async def _count(auth: AuthHarness, model: type, *where: Any) -> int:
    return int(await auth.db.scalar(select(func.count()).select_from(model).where(*where)) or 0)


async def _paid_order(auth: AuthHarness, student: Student) -> uuid.UUID:
    order = PaymentOrder(
        user_id=student.user_id,
        plan_id="crush_weekly",
        provider=PaymentProvider.RAZORPAY,
        status=PaymentStatus.ACTIVE,
        amount_paise=4900,
        currency="INR",
        razorpay_order_id=f"order_{uuid.uuid4().hex[:14]}",
        razorpay_payment_id=f"pay_{uuid.uuid4().hex[:14]}",
    )
    auth.db.add(order)
    await auth.db.commit()
    return order.id


async def test_it_needs_the_word(auth: AuthHarness) -> None:
    student = await make_student(auth)
    refused = await _delete(auth, confirm="yes")
    assert refused.status_code == 422
    assert refused.json()["code"] == "confirmation_required"
    assert await _count(auth, User, User.id == student.user_id) == 1


async def test_everything_of_theirs_goes(auth: AuthHarness) -> None:
    other = await make_student(auth)
    student = await make_student(auth)
    await like_directly(auth, student, other)
    await like_directly(auth, other, student)
    act_as(auth, student)
    assert await _count(auth, MediaAsset, MediaAsset.owner_id == student.user_id) > 0

    response = await _delete(auth, confirm="delete")
    assert response.status_code == 204, response.text

    assert await _count(auth, User, User.id == student.user_id) == 0
    assert await _count(auth, Profile, Profile.user_id == student.user_id) == 0
    assert await _count(auth, MediaAsset, MediaAsset.owner_id == student.user_id) == 0
    assert await _count(auth, UserSession, UserSession.user_id == student.user_id) == 0
    assert await _count(auth, Like, Like.from_user_id == student.user_id) == 0
    assert await _count(auth, Like, Like.to_user_id == student.user_id) == 0
    # The other student is untouched.
    assert await _count(auth, User, User.id == other.user_id) == 1
    # And this browser is signed out.
    assert (await auth.client.get("/v1/me")).status_code == 401


async def test_their_photos_leave_storage(auth: AuthHarness) -> None:
    student = await make_student(auth)
    owned = select(MediaAsset).where(MediaAsset.owner_id == student.user_id)
    assets = list((await auth.db.scalars(owned)).all())
    keys = [key for asset in assets for key in stored_keys(asset) if key]
    storage = auth.app.state.media_storage
    assert keys
    assert await storage.read(keys[-1], 10_000_000) is not None
    assert (await _delete(auth)).status_code == 204
    for key in keys:
        assert await storage.read(key, 10_000_000) is None, key


async def test_payment_records_stay_without_the_person(auth: AuthHarness) -> None:
    student = await make_student(auth)
    order_id = await _paid_order(auth, student)
    assert (await _delete(auth)).status_code == 204
    kept = await auth.db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.id == order_id)
        .execution_options(populate_existing=True)
    )
    assert kept is not None
    assert kept.user_id is None
    assert kept.amount_paise == 4900


async def test_the_email_waits_30_days_to_join_again(auth: AuthHarness) -> None:
    student = await make_student(auth)
    email = (await auth.client.get("/v1/me")).json()["email"]
    assert (await _delete(auth)).status_code == 204
    # Only a scramble of the address is kept, not the address.
    [kept] = list((await auth.db.scalars(select(DeletedAccount))).all())
    assert email not in kept.email_hash
    assert len(kept.email_hash) == 64

    challenge = await auth.start(email)
    refused = await auth.client.post(
        "/v1/auth/email/verify",
        json={"challengeId": challenge["challengeId"], "code": auth.mail.last_code(email)},
    )
    assert refused.status_code == 403
    assert refused.json()["code"] == "recently_deleted"

    # After 30 days they're welcome back, as someone new.
    await auth.db.execute(
        update(DeletedAccount).values(deleted_at=datetime.now(UTC) - timedelta(days=31))
    )
    await auth.db.commit()
    welcome = await auth.sign_in(email)
    assert welcome["isNewUser"] is True
    assert uuid.UUID(welcome["user"]["id"]) != student.user_id


async def test_deleting_needs_a_session(auth: AuthHarness) -> None:
    assert (await _delete(auth)).status_code == 401
