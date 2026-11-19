"""What Razorpay tells the server directly: packs, refunds, disputes, and the
orders nobody confirmed.

PAY-008: a swap pack confirmed only by the webhook was recorded as handled and
never delivered. PAY-009: a refunded or charged-back purchase kept what it
bought. Both are tested through the real webhook route with real signatures.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, update

from app.db.enums import PaymentStatus, SwapBonusReason
from app.db.models import OutboxEvent, SwapBonus, SwapPack, User
from app.db.models.payments import PaymentOrder
from app.modules.payments import service as payments
from app.modules.payments.razorpay import GatewayPayment, RazorpayError
from tests.auth.conftest import AuthHarness
from tests.payments.test_verify_payment import (
    _active_entitlements,
    _callback,
    _captured,
    _checkout,
    _deliver,
    _sign,
    _signature,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration

PACK = "swaps_5"
PACK_PRICE = 1900
PLAN_PRICE = 4900


async def _bonus(auth: AuthHarness) -> int:  # noqa: F811
    auth.db.expire_all()
    balance = await auth.db.scalar(select(func.sum(User.bonus_swaps)))
    return int(balance or 0)


async def _order(auth: AuthHarness, razorpay_order_id: str) -> PaymentOrder:  # noqa: F811
    auth.db.expire_all()
    order = await auth.db.scalar(
        select(PaymentOrder).where(PaymentOrder.razorpay_order_id == razorpay_order_id)
    )
    assert order is not None
    return order


def _event(event: str, payload: dict[str, Any]) -> tuple[bytes, str]:
    body = json.dumps({"entity": "event", "event": event, "payload": payload}).encode()
    return body, _sign(body)


def _refund(
    order_id: str, payment_id: str, *, amount: int, refunded: int, full: bool
) -> tuple[bytes, str]:
    return _event(
        "refund.processed",
        {
            "refund": {
                "entity": {
                    "id": f"rfnd_{uuid.uuid4().hex[:10]}",
                    "payment_id": payment_id,
                    "amount": refunded,
                }
            },
            "payment": {
                "entity": {
                    "id": payment_id,
                    "order_id": order_id,
                    "amount": amount,
                    "currency": "INR",
                    "status": "refunded",
                    "amount_refunded": refunded,
                    "refund_status": "full" if full else "partial",
                }
            },
        },
    )


async def _paid_by_webhook(
    auth: AuthHarness,  # noqa: F811
    *,
    plan_id: str | None = None,
    pack_id: str | None = None,
    amount: int,
) -> tuple[str, str]:
    checkout = await _checkout(auth, plan_id, pack_id)
    payment_id = f"pay_{uuid.uuid4().hex[:12]}"
    body, signature = _captured(checkout["orderId"], payment_id, amount=amount)
    response = await _deliver(auth, body, signature, f"evt_{uuid.uuid4().hex[:10]}")
    assert response.status_code == 200, response.text
    return checkout["orderId"], payment_id


# --- PAY-008: packs ------------------------------------------------------------------------------


async def test_a_pack_paid_only_through_the_webhook_is_delivered(auth: AuthHarness) -> None:  # noqa: F811
    """The app died between paying and confirming: only Razorpay reports it."""
    await verified_student(auth)
    before = await _bonus(auth)

    order_id, payment_id = await _paid_by_webhook(auth, pack_id=PACK, amount=PACK_PRICE)

    assert await _bonus(auth) == before + 5
    order = await _order(auth, order_id)
    assert order.status is PaymentStatus.ACTIVE
    assert order.razorpay_payment_id == payment_id
    # And its receipt goes out, as a plan's does.
    receipt = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "payment.confirmed")
    )
    assert receipt == {"orderId": str(order.id)}


async def test_the_same_pack_reported_twice_is_delivered_once(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    before = await _bonus(auth)
    checkout = await _checkout(auth, None, PACK)
    body, signature = _captured(checkout["orderId"], "pay_PackTwice01", amount=PACK_PRICE)
    assert (await _deliver(auth, body, signature, "evt_pack_1")).status_code == 200
    assert (await _deliver(auth, body, signature, "evt_pack_2")).status_code == 200
    assert await _bonus(auth) == before + 5


async def test_a_pack_withdrawn_after_checkout_is_still_delivered_once_paid(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """The money was taken for what was on sale; withdrawing it since changes nothing."""
    await verified_student(auth)
    before = await _bonus(auth)
    checkout = await _checkout(auth, None, PACK)
    await auth.db.execute(update(SwapPack).where(SwapPack.id == PACK).values(is_active=False))
    await auth.db.commit()
    try:
        body, signature = _captured(checkout["orderId"], "pay_Withdrawn01", amount=PACK_PRICE)
        assert (await _deliver(auth, body, signature, "evt_withdrawn")).status_code == 200
        assert await _bonus(auth) == before + 5
    finally:
        await auth.db.execute(update(SwapPack).where(SwapPack.id == PACK).values(is_active=True))
        await auth.db.commit()


async def test_the_redirect_after_a_pack_says_swaps(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    checkout = await _checkout(auth, None, PACK)
    response = await _callback(
        auth,
        {
            "razorpay_payment_id": "pay_PackRedirect1",
            "razorpay_order_id": checkout["orderId"],
            "razorpay_signature": _signature(checkout["orderId"], "pay_PackRedirect1"),
        },
    )
    assert response.headers["location"] == "/plan?payment=success&bought=swaps"


# --- PAY-009: refunds and disputes ---------------------------------------------------------------


async def test_a_full_refund_ends_the_plan(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    order_id, payment_id = await _paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    assert await _active_entitlements(auth) == 1

    body, signature = _refund(
        order_id, payment_id, amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await _deliver(auth, body, signature, "evt_refund_full")).status_code == 200

    assert await _active_entitlements(auth) == 0
    assert (await _order(auth, order_id)).status is PaymentStatus.REFUNDED
    # A second report of the same refund changes nothing.
    assert (await _deliver(auth, body, signature, "evt_refund_again")).status_code == 200
    assert await _active_entitlements(auth) == 0


async def test_a_partial_refund_leaves_the_plan(auth: AuthHarness) -> None:  # noqa: F811
    """A partial refund is a gesture an operator chose: the purchase stands."""
    await verified_student(auth)
    order_id, payment_id = await _paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    body, signature = _refund(order_id, payment_id, amount=PLAN_PRICE, refunded=1000, full=False)
    assert (await _deliver(auth, body, signature, "evt_refund_part")).status_code == 200
    assert await _active_entitlements(auth) == 1
    assert (await _order(auth, order_id)).status is PaymentStatus.ACTIVE


async def test_a_refunded_pack_takes_back_the_swaps_still_held(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    before = await _bonus(auth)
    order_id, payment_id = await _paid_by_webhook(auth, pack_id=PACK, amount=PACK_PRICE)
    assert await _bonus(auth) == before + 5

    body, signature = _refund(
        order_id, payment_id, amount=PACK_PRICE, refunded=PACK_PRICE, full=True
    )
    assert (await _deliver(auth, body, signature, "evt_refund_pack")).status_code == 200
    assert await _bonus(auth) == before


async def test_a_lost_dispute_ends_the_plan(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    order_id, payment_id = await _paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    opened, opened_signature = _event(
        "payment.dispute.created",
        {"dispute": {"entity": {"id": "disp_1", "payment_id": payment_id}}},
    )
    assert (await _deliver(auth, opened, opened_signature, "evt_dispute_open")).status_code == 200
    assert await _active_entitlements(auth) == 1  # argued over, not yet lost

    lost, lost_signature = _event(
        "payment.dispute.lost",
        {"dispute": {"entity": {"id": "disp_1", "payment_id": payment_id}}},
    )
    assert (await _deliver(auth, lost, lost_signature, "evt_dispute_lost")).status_code == 200
    assert await _active_entitlements(auth) == 0
    assert (await _order(auth, order_id)).status is PaymentStatus.REFUNDED


async def test_a_refunded_first_plan_takes_back_the_invite_thank_you(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """Otherwise buying and refunding a plan would farm the invite bonus."""
    inviter = await verified_student(auth)
    buyer = await verified_student(auth)
    await auth.db.execute(
        update(User)
        .where(User.id == uuid.UUID(buyer["user"]["id"]))
        .values(invited_by_id=uuid.UUID(inviter["user"]["id"]))
    )
    await auth.db.commit()
    before = await _bonus(auth)

    order_id, payment_id = await _paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    assert await _bonus(auth) > before  # both sides thanked
    body, signature = _refund(
        order_id, payment_id, amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await _deliver(auth, body, signature, "evt_refund_invite")).status_code == 200

    assert await _bonus(auth) == before
    left = await auth.db.scalar(
        select(func.count())
        .select_from(SwapBonus)
        .where(
            SwapBonus.reason.in_(
                [SwapBonusReason.FIRST_PURCHASE_BY_INVITE, SwapBonusReason.FRIEND_FIRST_PURCHASE]
            )
        )
    )
    assert left == 0  # a real first purchase later is thanked as one


# --- reconciliation ------------------------------------------------------------------------------


class _Ledger:
    """Razorpay's list of an order's payments, as the reconciler asks for it."""

    def __init__(self, payments: dict[str, list[GatewayPayment]], *, fail: bool = False) -> None:
        self.payments = payments
        self.fail = fail
        self.asked: list[str] = []

    async def order_payments(self, order_id: str) -> list[GatewayPayment]:
        self.asked.append(order_id)
        if self.fail:
            raise RazorpayError("Razorpay is away")
        return self.payments.get(order_id, [])


async def _stale(auth: AuthHarness, order_id: str) -> None:  # noqa: F811
    await auth.db.execute(
        update(PaymentOrder)
        .where(PaymentOrder.razorpay_order_id == order_id)
        .values(created_at=datetime.now(UTC) - timedelta(minutes=45))
    )
    await auth.db.commit()


async def test_an_order_nobody_confirmed_is_delivered_by_the_reconciler(
    auth: AuthHarness,  # noqa: F811
) -> None:
    """The net under the webhook: no app confirmation, and no webhook either."""
    await verified_student(auth)
    checkout = await _checkout(auth, "crush_weekly")
    await _stale(auth, checkout["orderId"])
    ledger = _Ledger(
        {
            checkout["orderId"]: [
                GatewayPayment("pay_Failed00001", checkout["orderId"], PLAN_PRICE, "INR", "failed"),
                GatewayPayment(
                    "pay_Taken000001", checkout["orderId"], PLAN_PRICE, "INR", "captured"
                ),
            ]
        }
    )

    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, ledger) == 1
    assert await _active_entitlements(auth) == 1
    order = await _order(auth, checkout["orderId"])
    assert order.razorpay_payment_id == "pay_Taken000001"

    async with auth.app.state.db.session() as db:  # nothing left to do
        assert await payments.reconcile(db, ledger) == 0


async def test_the_reconciler_leaves_recent_and_unpaid_orders_alone(
    auth: AuthHarness,  # noqa: F811
) -> None:
    await verified_student(auth)
    recent = await _checkout(auth, "crush_weekly")
    ledger = _Ledger({})
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, ledger) == 0
    assert ledger.asked == []  # too recent to ask about

    await _stale(auth, recent["orderId"])
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, ledger) == 0
    assert ledger.asked == [recent["orderId"]]
    assert (await _order(auth, recent["orderId"])).status is PaymentStatus.CREATED

    away = _Ledger({}, fail=True)
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, away) == 0
