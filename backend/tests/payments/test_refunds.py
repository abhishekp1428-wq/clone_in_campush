"""The owner's Refund button, and who else can see payments.

Every operator can see a student's payments (support needs them to answer "I
paid and nothing happened"); only the owner's role can refund, always in full,
with a reason, and the refund ends what was bought once Razorpay takes it.
"""

from __future__ import annotations

import uuid

import httpx
import pytest
from sqlalchemy import select

from app.db.enums import AdminRole, PaymentStatus, RefundReason, RefundStatus
from app.db.models import AuditLog, PaymentRefund
from tests.admin.test_console import _as_operator, _operator
from tests.auth.conftest import AuthHarness
from tests.payments.support import (
    PACK,
    PLAN_PRICE,
    active_entitlements,
    bonus,
    deliver,
    gateway,
    order_row,
    pay,
    refund_event,
)
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration


async def _paid_student(auth: AuthHarness, payment_id: str = "pay_OwnerRefund1") -> tuple[str, str]:
    student = await verified_student(auth)
    paid = await pay(auth, "crush_weekly", payment_id)
    return student["user"]["id"], paid["orderId"]


async def _refund(
    auth: AuthHarness, jar: httpx.Cookies, order_id: str, reason: str
) -> httpx.Response:
    _as_operator(auth, jar)
    return await auth.client.post(f"/v1/admin/payments/{order_id}/refund", json={"reason": reason})


async def test_the_owner_refunds_a_plan_and_it_ends_at_once(auth: AuthHarness) -> None:
    user_id, order_id = await _paid_student(auth)
    assert await active_entitlements(auth) == 1
    owner, jar = await _operator(auth, AdminRole.ADMIN)
    owner_id = owner.id

    refunded = await _refund(auth, jar, order_id, "Charged by mistake, student asked.")
    assert refunded.status_code == 200, refunded.text
    [line] = refunded.json()
    assert (line["state"], line["refundReason"]) == ("refunded", "owner")
    assert line["refundNote"] == "Charged by mistake, student asked."
    assert line["refund"]["status"] == "processed"
    assert gateway(auth).refunded == {"pay_OwnerRefund1": PLAN_PRICE}
    assert await active_entitlements(auth) == 0
    assert (await order_row(auth, order_id)).status is PaymentStatus.REFUNDED
    logged = await auth.db.scalar(
        select(AuditLog).where(AuditLog.action == "admin.payment_refunded")
    )
    assert logged is not None
    assert logged.actor_admin_id == owner_id

    # Razorpay's own word that it went through changes nothing more.
    body, sig = refund_event(
        "ignored", "pay_OwnerRefund1", amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await deliver(auth, body, sig, "evt_owner_refund")).status_code == 200
    assert await active_entitlements(auth) == 0
    history = (await auth.client.get(f"/v1/admin/users/{user_id}/payments")).json()
    assert [line["state"] for line in history] == ["refunded"]


async def test_a_refunded_pack_takes_back_its_swaps(auth: AuthHarness) -> None:
    await verified_student(auth)
    before = await bonus(auth)
    paid = await pay(auth, None, "pay_OwnerPack001", pack_id=PACK)
    assert await bonus(auth) == before + 5
    _, jar = await _operator(auth, AdminRole.ADMIN)
    assert (await _refund(auth, jar, paid["orderId"], "Bought twice by mistake")).status_code == 200
    assert await bonus(auth) == before


async def test_only_the_owner_can_refund(auth: AuthHarness) -> None:
    user_id, order_id = await _paid_student(auth)
    for role in (AdminRole.MODERATOR, AdminRole.SUPPORT):
        _, jar = await _operator(auth, role, email=f"{role.value}-{uuid.uuid4().hex[:4]}@x.test")
        refused = await _refund(auth, jar, order_id, "I'd like to refund this")
        assert refused.status_code == 403, role
        # But they can see the payments, to help the student.
        listed = await auth.client.get(f"/v1/admin/users/{user_id}/payments")
        assert listed.status_code == 200, listed.text
        assert [line["paymentId"] for line in listed.json()] == ["pay_OwnerRefund1"]
    assert gateway(auth).refunded == {}
    assert await active_entitlements(auth) == 1


async def test_a_refund_needs_a_reason_and_happens_once(auth: AuthHarness) -> None:
    _, order_id = await _paid_student(auth)
    _, jar = await _operator(auth, AdminRole.ADMIN)
    assert (await _refund(auth, jar, order_id, "")).status_code == 422
    assert (await _refund(auth, jar, order_id, "Student asked")).status_code == 200
    again = await _refund(auth, jar, order_id, "Student asked again")
    assert again.status_code == 409
    assert len(gateway(auth).refunded) == 1


async def test_when_razorpay_cant_take_it_the_plan_stays_until_it_does(auth: AuthHarness) -> None:
    _, order_id = await _paid_student(auth)
    _, jar = await _operator(auth, AdminRole.ADMIN)
    gateway(auth).refund_refusal = None
    waiting = await _refund(auth, jar, order_id, "Student asked")
    assert waiting.status_code == 503
    assert waiting.json()["code"] == "refund_not_sent"
    assert await active_entitlements(auth) == 1
    auth.db.expire_all()
    [refund] = list((await auth.db.scalars(select(PaymentRefund))).all())
    assert (refund.status, refund.reason) == (RefundStatus.PENDING, RefundReason.OWNER)

    # The reconciler sends it; Razorpay's webhook then ends the plan.
    from app.modules.payments import service as payments

    gateway(auth).refund_refusal = ""
    async with auth.app.state.db.session() as db:
        await payments.reconcile(db, gateway(auth), auth.app.state.settings)
    body, sig = refund_event(
        "ignored", "pay_OwnerRefund1", amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await deliver(auth, body, sig, "evt_refund_later")).status_code == 200
    assert await active_entitlements(auth) == 0


async def test_an_unpaid_order_cant_be_refunded(auth: AuthHarness) -> None:
    from tests.payments.support import checkout

    await verified_student(auth)
    made = await checkout(auth)
    _, jar = await _operator(auth, AdminRole.ADMIN)
    refused = await _refund(auth, jar, made["orderId"], "Student asked")
    assert refused.status_code == 409
    assert refused.json()["code"] == "payment_not_refundable"
