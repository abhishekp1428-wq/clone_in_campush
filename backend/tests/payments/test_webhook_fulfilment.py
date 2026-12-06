"""What Razorpay tells the server directly: packs, failed attempts, refunds,
disputes, payments that can't be delivered, and orders nobody confirmed.

PAY-008: a swap pack confirmed only by the webhook was recorded as handled and
never delivered. PAY-009: a refunded or charged-back purchase kept what it
bought. Both are tested through the real webhook route with real signatures.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import func, select, update

from app.db.enums import PaymentStatus, RefundReason, RefundStatus, SwapBonusReason
from app.db.models import OutboxEvent, PaymentRefund, SwapBonus, SwapPack, User
from app.modules.payments import service as payments
from app.modules.payments.razorpay import GatewayPayment
from tests.auth.conftest import AuthHarness
from tests.payments.support import (
    PACK,
    PACK_PRICE,
    PLAN_PRICE,
    active_entitlements,
    bonus,
    captured,
    checkout,
    confirm,
    deliver,
    event,
    gateway,
    order_row,
    paid_by_webhook,
    refund_event,
    stale,
    status,
)
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration


# --- PAY-008: packs ------------------------------------------------------------------------------


async def test_a_pack_paid_only_through_the_webhook_is_delivered(auth: AuthHarness) -> None:
    """The page closed before it could confirm: only Razorpay reports it."""
    await verified_student(auth)
    before = await bonus(auth)
    made, payment_id = await paid_by_webhook(auth, pack_id=PACK, amount=PACK_PRICE)
    assert await bonus(auth) == before + 5
    order = await order_row(auth, made["orderId"])
    assert (order.status, order.razorpay_payment_id) == (PaymentStatus.ACTIVE, payment_id)
    receipt = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "payment.confirmed")
    )
    assert receipt == {"orderId": made["orderId"]}


async def test_the_same_pack_reported_twice_is_delivered_once(auth: AuthHarness) -> None:
    await verified_student(auth)
    before = await bonus(auth)
    made = await checkout(auth, None, PACK)
    body, sig = captured(made["razorpayOrderId"], "pay_PackTwice01", amount=PACK_PRICE)
    assert (await deliver(auth, body, sig, "evt_pack_1")).status_code == 200
    assert (await deliver(auth, body, sig, "evt_pack_2")).status_code == 200
    assert await bonus(auth) == before + 5


async def test_a_pack_withdrawn_after_checkout_is_still_delivered_once_paid(
    auth: AuthHarness,
) -> None:
    """The money was taken for what was on sale; withdrawing it since changes nothing."""
    await verified_student(auth)
    before = await bonus(auth)
    made = await checkout(auth, None, PACK)
    await auth.db.execute(update(SwapPack).where(SwapPack.id == PACK).values(is_active=False))
    await auth.db.commit()
    try:
        body, sig = captured(made["razorpayOrderId"], "pay_Withdrawn01", amount=PACK_PRICE)
        assert (await deliver(auth, body, sig, "evt_withdrawn")).status_code == 200
        assert await bonus(auth) == before + 5
    finally:
        await auth.db.execute(update(SwapPack).where(SwapPack.id == PACK).values(is_active=True))
        await auth.db.commit()


# --- failed attempts -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("reason", "source", "code"),
    [
        ("payment_cancelled", "customer", "cancelled"),
        ("insufficient_funds", "bank", "declined"),
        ("payment_timed_out", "customer", "timed_out"),
        ("server_error", "internal", "failed"),
    ],
)
async def test_razorpays_word_on_a_failed_attempt_reaches_the_app(
    auth: AuthHarness, reason: str, source: str, code: str
) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = event(
        "payment.failed",
        {
            "payment": {
                "entity": {
                    "id": f"pay_{uuid.uuid4().hex[:10]}",
                    "order_id": made["razorpayOrderId"],
                    "status": "failed",
                    "error_reason": reason,
                    "error_source": source,
                    "error_description": "Words that are Razorpay's, never shown.",
                }
            }
        },
    )
    assert (await deliver(auth, body, sig, f"evt_fail_{code}")).status_code == 200
    shown = await status(auth, made["orderId"])
    assert (shown["state"], shown["failureCode"]) == ("failed", code)


# --- money that can't be delivered goes back -----------------------------------------------------


async def _refunds(auth: AuthHarness) -> list[PaymentRefund]:
    auth.db.expire_all()
    return list((await auth.db.scalars(select(PaymentRefund))).all())


async def test_a_second_payment_for_a_paid_order_is_refunded(auth: AuthHarness) -> None:
    """Two tabs, two payments: the first buys it, the second goes back by itself."""
    await verified_student(auth)
    made = await checkout(auth)
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_First000001"), "evt_first")
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_Second00001"), "evt_second")
    assert await active_entitlements(auth) == 1
    [refund] = await _refunds(auth)
    assert (refund.razorpay_payment_id, refund.reason) == (
        "pay_Second00001",
        RefundReason.DUPLICATE,
    )
    assert refund.status is RefundStatus.PROCESSED
    assert gateway(auth).refunded == {"pay_Second00001": PLAN_PRICE}
    order = await order_row(auth, made["orderId"])
    assert (order.status, order.razorpay_payment_id) == (PaymentStatus.ACTIVE, "pay_First000001")
    lines = (await auth.client.get("/v1/payments/history")).json()
    assert sorted((line["paymentId"], line["state"]) for line in lines) == [
        ("pay_First000001", "paid"),
        ("pay_Second00001", "refunded"),
    ]


async def test_a_plan_paid_while_another_runs_is_refunded(auth: AuthHarness) -> None:
    """Both plans' pages open, both paid: granting the second would throw away
    days of the first, so it goes back instead."""
    await verified_student(auth)
    weekly = await checkout(auth, "crush_weekly")
    monthly = await checkout(auth, "crush_plus_monthly")
    weekly_order = weekly["razorpayOrderId"]
    await deliver(auth, *captured(monthly["razorpayOrderId"], "pay_Monthly0001", amount=9900), "e1")
    await deliver(auth, *captured(weekly_order, "pay_Weekly00001"), "e2")
    plan = (await auth.client.get("/v1/payments/subscription")).json()
    assert plan["planId"] == "crush_plus_monthly"
    shown = await status(auth, weekly["orderId"])
    assert (shown["state"], shown["refundedBecause"]) == ("refunded", "plan_conflict")
    assert gateway(auth).refunded == {"pay_Weekly00001": PLAN_PRICE}


async def test_a_payment_for_the_wrong_amount_grants_nothing_and_goes_back(
    auth: AuthHarness,
) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpShort0001", amount=100)
    assert (await deliver(auth, body, sig, "evt_short_1")).status_code == 200
    assert await active_entitlements(auth) == 0
    [refund] = await _refunds(auth)
    assert refund.reason is RefundReason.AMOUNT_MISMATCH
    # What was actually paid goes back, not the order's price.
    assert gateway(auth).refunded == {"pay_RzpShort0001": 100}


async def test_a_refund_razorpay_cant_take_now_is_retried_by_the_reconciler(
    auth: AuthHarness,
) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    gateway(auth).refund_refusal = None  # unreachable
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_First000002"), "evt_a")
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_Second00002"), "evt_b")
    [refund] = await _refunds(auth)
    assert (refund.status, refund.error_code) == (RefundStatus.PENDING, "unreachable")

    gateway(auth).refund_refusal = ""
    async with auth.app.state.db.session() as db:
        await payments.reconcile(db, gateway(auth), auth.app.state.settings)
    [refund] = await _refunds(auth)
    assert refund.status is RefundStatus.PROCESSED
    assert refund.razorpay_refund_id


async def test_a_refund_whose_answer_was_lost_isnt_asked_for_twice(auth: AuthHarness) -> None:
    """Razorpay took it but the answer never came back: the second request is
    refused as too much, and the refund it already made is found instead."""
    from app.modules.payments import refunds

    await verified_student(auth)
    made = await checkout(auth)
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_First000003"), "evt_c")
    gateway(auth).refund_refusal = None
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_Second00003"), "evt_d")
    gateway(auth).refunded["pay_Second00003"] = PLAN_PRICE  # Razorpay made it after all
    gateway(auth).refund_refusal = ""
    async with auth.app.state.db.session() as db:
        assert await refunds.send_due(db, gateway(auth)) == 1
    [refund] = await _refunds(auth)
    assert refund.status is RefundStatus.PROCESSED
    assert refund.razorpay_refund_id == "rfnd_seen_d00003"  # the one Razorpay already had


# --- PAY-009: refunds and disputes ---------------------------------------------------------------


async def test_a_full_refund_ends_the_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made, payment_id = await paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    assert await active_entitlements(auth) == 1
    body, sig = refund_event(
        made["razorpayOrderId"], payment_id, amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await deliver(auth, body, sig, "evt_refund_full")).status_code == 200
    assert await active_entitlements(auth) == 0
    assert (await order_row(auth, made["orderId"])).status is PaymentStatus.REFUNDED
    assert (await deliver(auth, body, sig, "evt_refund_again")).status_code == 200
    assert await active_entitlements(auth) == 0


async def test_a_partial_refund_leaves_the_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made, payment_id = await paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    body, sig = refund_event(
        made["razorpayOrderId"], payment_id, amount=PLAN_PRICE, refunded=1000, full=False
    )
    assert (await deliver(auth, body, sig, "evt_refund_part")).status_code == 200
    assert await active_entitlements(auth) == 1
    assert (await order_row(auth, made["orderId"])).status is PaymentStatus.ACTIVE


async def test_a_failed_refund_leaves_the_plan_and_is_marked(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_First000004"), "evt_e")
    gateway(auth).refund_status = "pending"
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_Second00004"), "evt_f")
    [refund] = await _refunds(auth)
    assert refund.status is RefundStatus.REQUESTED
    body, sig = refund_event(
        made["razorpayOrderId"],
        "pay_Second00004",
        amount=PLAN_PRICE,
        refunded=PLAN_PRICE,
        full=True,
        refund_id=refund.razorpay_refund_id,
        name="refund.failed",
    )
    assert (await deliver(auth, body, sig, "evt_refund_failed")).status_code == 200
    [refund] = await _refunds(auth)
    assert refund.status is RefundStatus.FAILED
    assert await active_entitlements(auth) == 1


async def test_a_refunded_pack_takes_back_the_swaps_still_held(auth: AuthHarness) -> None:
    await verified_student(auth)
    before = await bonus(auth)
    made, payment_id = await paid_by_webhook(auth, pack_id=PACK, amount=PACK_PRICE)
    assert await bonus(auth) == before + 5
    body, sig = refund_event(
        made["razorpayOrderId"], payment_id, amount=PACK_PRICE, refunded=PACK_PRICE, full=True
    )
    assert (await deliver(auth, body, sig, "evt_refund_pack")).status_code == 200
    assert await bonus(auth) == before


async def test_a_lost_dispute_ends_the_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made, payment_id = await paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    opened, opened_sig = event(
        "payment.dispute.created",
        {"dispute": {"entity": {"id": "disp_1", "payment_id": payment_id}}},
    )
    assert (await deliver(auth, opened, opened_sig, "evt_dispute_open")).status_code == 200
    assert await active_entitlements(auth) == 1  # argued over, not yet lost
    lost, lost_sig = event(
        "payment.dispute.lost",
        {"dispute": {"entity": {"id": "disp_1", "payment_id": payment_id}}},
    )
    assert (await deliver(auth, lost, lost_sig, "evt_dispute_lost")).status_code == 200
    assert await active_entitlements(auth) == 0
    assert (await order_row(auth, made["orderId"])).status is PaymentStatus.REFUNDED


async def test_a_refunded_first_plan_takes_back_the_invite_thank_you(auth: AuthHarness) -> None:
    """Otherwise buying and refunding a plan would farm the invite bonus."""
    inviter = await verified_student(auth)
    buyer = await verified_student(auth)
    await auth.db.execute(
        update(User)
        .where(User.id == uuid.UUID(buyer["user"]["id"]))
        .values(invited_by_id=uuid.UUID(inviter["user"]["id"]))
    )
    await auth.db.commit()
    before = await bonus(auth)
    made, payment_id = await paid_by_webhook(auth, plan_id="crush_weekly", amount=PLAN_PRICE)
    assert await bonus(auth) > before  # both sides thanked
    body, sig = refund_event(
        made["razorpayOrderId"], payment_id, amount=PLAN_PRICE, refunded=PLAN_PRICE, full=True
    )
    assert (await deliver(auth, body, sig, "evt_refund_invite")).status_code == 200
    assert await bonus(auth) == before
    left = await auth.db.scalar(
        select(func.count())
        .select_from(SwapBonus)
        .where(
            SwapBonus.reason.in_(
                [SwapBonusReason.FIRST_PURCHASE_BY_INVITE, SwapBonusReason.FRIEND_FIRST_PURCHASE]
            )
        )
    )
    assert left == 0


# --- reconciliation ------------------------------------------------------------------------------


async def test_an_order_nobody_confirmed_is_delivered_by_the_reconciler(auth: AuthHarness) -> None:
    """The net under the webhook: no page confirmation, and no webhook either."""
    await verified_student(auth)
    made = await checkout(auth, "crush_weekly")
    await stale(auth, made["orderId"])
    rzp = made["razorpayOrderId"]
    gateway(auth).order_ledger[rzp] = [
        GatewayPayment("pay_Failed00001", rzp, PLAN_PRICE, "INR", "failed"),
        GatewayPayment("pay_Taken000001", rzp, PLAN_PRICE, "INR", "captured"),
    ]
    settings = auth.app.state.settings
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, gateway(auth), settings) == 1
    assert await active_entitlements(auth) == 1
    assert (await order_row(auth, made["orderId"])).razorpay_payment_id == "pay_Taken000001"
    async with auth.app.state.db.session() as db:  # nothing left to do
        assert await payments.reconcile(db, gateway(auth), settings) == 0


async def test_the_reconciler_refunds_a_second_captured_payment(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth, "crush_weekly")
    await stale(auth, made["orderId"])
    rzp = made["razorpayOrderId"]
    gateway(auth).order_ledger[rzp] = [
        GatewayPayment("pay_TakenOne001", rzp, PLAN_PRICE, "INR", "captured"),
        GatewayPayment("pay_TakenTwo001", rzp, PLAN_PRICE, "INR", "captured"),
    ]
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, gateway(auth), auth.app.state.settings) == 2
    assert await active_entitlements(auth) == 1
    assert gateway(auth).refunded == {"pay_TakenTwo001": PLAN_PRICE}


async def test_the_reconciler_leaves_recent_and_unpaid_orders_alone(auth: AuthHarness) -> None:
    await verified_student(auth)
    recent = await checkout(auth, "crush_weekly")
    settings = auth.app.state.settings
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, gateway(auth), settings) == 0
    await stale(auth, recent["orderId"])
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, gateway(auth), settings) == 0
    assert (await order_row(auth, recent["orderId"])).status is PaymentStatus.CREATED
    gateway(auth).fail = True
    async with auth.app.state.db.session() as db:
        assert await payments.reconcile(db, gateway(auth), settings) == 0


async def test_a_page_confirmation_after_a_refund_changes_nothing(auth: AuthHarness) -> None:
    """The page reporting a payment that was already sent back doesn't revive it."""
    await verified_student(auth)
    made = await checkout(auth)
    await deliver(auth, *captured(made["razorpayOrderId"], "pay_Refunded0001"), "evt_g")
    body, sig = refund_event(
        made["razorpayOrderId"],
        "pay_Refunded0001",
        amount=PLAN_PRICE,
        refunded=PLAN_PRICE,
        full=True,
    )
    await deliver(auth, body, sig, "evt_h")
    confirmed = await confirm(auth, made, "pay_Refunded0001")
    assert confirmed.status_code == 200
    assert confirmed.json()["state"] == "refunded"
    assert await active_entitlements(auth) == 0
