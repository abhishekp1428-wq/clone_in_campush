"""Paying on our own payment page: checkout in the app, the one-time link, the
page's confirmation, and how it races Razorpay's webhook.

A payment counts only when Razorpay signed it for this order and Razorpay's own
record says it was captured. Nothing the app or the page says decides that.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.db.models.payments import PaymentOrder, PaymentWebhookEvent
from tests.auth.conftest import AuthHarness
from tests.conftest import make_settings
from tests.payments.support import (
    PLAN_PRICE,
    PLUS_PRICE,
    active_entitlements,
    captured,
    checkout,
    confirm,
    deliver,
    gateway,
    page,
    pay,
    sign,
    signature,
    status,
)
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration


# --- checkout -------------------------------------------------------------------------------------


async def test_checkout_makes_the_order_at_razorpay_and_a_one_time_link(auth: AuthHarness) -> None:
    """A payment against an id Razorpay never issued can't be captured: the
    order exists there first, for the plan's own price. The app gets a link to
    the payment page, with its key in the fragment, never in the path."""
    await verified_student(auth)
    made = await checkout(auth, "crush_weekly")

    [call] = gateway(auth).created
    assert (call["amount"], call["currency"]) == (PLAN_PRICE, "INR")
    assert call["notes"] == {"order": made["orderId"], "item": "crush_weekly"}
    assert made["amount"] == PLAN_PRICE
    assert made["name"] == "Crush"
    page_url = auth.app.state.settings.effective_payment_page_url
    assert made["payUrl"].startswith(f"{page_url}#t=")
    assert len(made["token"]) >= 40
    expires = datetime.fromisoformat(made["expiresAt"]) - datetime.now(UTC)
    assert timedelta(minutes=29) < expires <= timedelta(minutes=30)
    # Razorpay's ids never reach the app: it only watches our order.
    assert "razorpayOrderId" not in (await status(auth, made["orderId"]))


async def test_only_a_scramble_of_the_link_is_stored(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    row = await auth.db.get(PaymentOrder, uuid.UUID(made["orderId"]))
    assert row is not None
    assert row.handoff_token_hash
    assert made["token"] not in row.handoff_token_hash


async def test_an_unknown_plan_cannot_be_checked_out(auth: AuthHarness) -> None:
    await verified_student(auth)
    response = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_plus_free", "idempotencyKey": "k" * 10}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_plan"


async def test_checkout_needs_a_session(auth: AuthHarness) -> None:
    response = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": "k" * 10}
    )
    assert response.status_code == 401


async def test_checkout_fails_loudly_when_razorpay_refuses(auth: AuthHarness) -> None:
    await verified_student(auth)
    gateway(auth).fail = True
    response = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": "k" * 10}
    )
    assert response.status_code == 503
    assert response.json()["code"] == "payment_provider_unavailable"


async def test_the_same_tap_retried_is_one_order_with_a_fresh_link(auth: AuthHarness) -> None:
    await verified_student(auth)
    first = await checkout(auth, key="same-tap-0001")
    again = await checkout(auth, key="same-tap-0001")
    assert again["orderId"] == first["orderId"]
    assert len(gateway(auth).created) == 1
    # The old link stops working; the new one opens the page.
    assert (await page(auth, "view", token=first["token"])).status_code == 404
    assert (await page(auth, "view", token=again["token"])).json()["state"] == "ready"


async def test_choosing_another_plan_ends_the_unpaid_ones_links(auth: AuthHarness) -> None:
    """Two unpaid plans open at once could both be paid."""
    await verified_student(auth)
    weekly = await checkout(auth, "crush_weekly")
    monthly = await checkout(auth, "crush_plus_monthly")
    assert (await page(auth, "view", token=weekly["token"])).json()["state"] == "expired"
    assert (await page(auth, "view", token=monthly["token"])).json()["state"] == "ready"
    assert (await status(auth, weekly["orderId"]))["state"] == "expired"


# --- the payment page -----------------------------------------------------------------------------


async def test_the_page_shows_what_is_being_paid_for_and_whose_account(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    made = await checkout(auth, "crush_plus_monthly")
    shown = (await page(auth, "view", token=made["token"])).json()
    assert shown["state"] == "ready"
    assert (shown["name"], shown["amount"], shown["currency"]) == ("Crush+", PLUS_PRICE, "INR")
    email = student["user"]["email"]
    # Recognisable to the student, not readable by whoever holds the link.
    assert shown["accountHint"].startswith(email[:2])
    assert email not in shown["accountHint"]
    assert shown["checkout"]["razorpayOrderId"] == made["razorpayOrderId"]
    assert shown["checkout"]["keyId"] == auth.app.state.settings.razorpay_key_id


async def test_an_expired_link_cant_start_a_payment(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    await auth.db.execute(
        update(PaymentOrder)
        .where(PaymentOrder.id == uuid.UUID(made["orderId"]))
        .values(handoff_expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    shown = (await page(auth, "view", token=made["token"])).json()
    assert shown["state"] == "expired"
    assert shown["checkout"] is None
    assert (await status(auth, made["orderId"]))["state"] == "expired"


@pytest.mark.parametrize("token", ["x" * 43, "not-a-token", "a" * 200])
async def test_a_made_up_link_opens_nothing(auth: AuthHarness, token: str) -> None:
    await verified_student(auth)
    await checkout(auth)
    response = await page(auth, "view", token=token)
    assert response.status_code in (404, 422)


async def test_only_the_payment_page_may_call_the_page_endpoints(auth: AuthHarness) -> None:
    """The page's calls carry no session; its origin is part of the proof."""
    await verified_student(auth)
    made = await checkout(auth)
    auth.app.state.settings = make_settings(payment_page_url="https://pay.example.test/")
    for origin in ("https://evil.example", "http://testserver"):
        refused = await auth.client.post(
            "/v1/payments/handoff/view", json={"token": made["token"]}, headers={"Origin": origin}
        )
        assert refused.status_code == 403
        assert refused.json()["code"] == "origin_not_allowed"
    allowed = await auth.client.post(
        "/v1/payments/handoff/view",
        json={"token": made["token"]},
        headers={"Origin": "https://pay.example.test"},
    )
    assert allowed.status_code == 200, allowed.text


async def test_a_failed_attempt_is_told_to_the_app_and_cleared_on_the_next(
    auth: AuthHarness,
) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    told = await page(auth, "failed", token=made["token"], code="declined")
    assert told.status_code == 204
    shown = await status(auth, made["orderId"])
    assert (shown["state"], shown["failureCode"]) == ("failed", "declined")
    # Opening the page again is a new attempt: the app shows it as waiting.
    await page(auth, "view", token=made["token"])
    assert (await status(auth, made["orderId"]))["state"] == "pending"


async def test_the_page_can_only_report_known_failure_codes(auth: AuthHarness) -> None:
    """Whatever it says is shown in the app, so it can't be words of its own."""
    await verified_student(auth)
    made = await checkout(auth)
    forged = await page(auth, "failed", token=made["token"], code="Call 99999 to unlock")
    assert forged.status_code == 422


# --- confirming a payment -------------------------------------------------------------------------


@pytest.mark.parametrize("payment_id", ["pay_test_free_plus", "pay_demo_anything"])
async def test_a_made_up_payment_buys_nothing(auth: AuthHarness, payment_id: str) -> None:
    await verified_student(auth)
    made = await checkout(auth, "crush_plus_monthly")
    response = await confirm(auth, made, payment_id, "0" * 64)
    assert response.status_code == 400
    assert response.json()["code"] == "invalid_signature"
    assert await active_entitlements(auth) == 0


async def test_a_signature_for_another_payment_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    response = await confirm(
        auth, made, "pay_RzpReal0001", signature(made["razorpayOrderId"], "pay_SomeoneElse")
    )
    assert response.status_code == 400
    assert await active_entitlements(auth) == 0


async def test_a_signed_payment_grants_the_plan_the_order_was_for(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth, "crush_weekly")
    confirmed = await confirm(auth, made, "pay_RzpReal0002")
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["state"] == "paid"
    assert confirmed.json()["checkout"] is None  # nothing left to pay

    shown = await status(auth, made["orderId"])
    assert (shown["state"], shown["planId"]) == ("paid", "crush_weekly")
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert (quota["planId"], quota["allowance"]) == ("crush_weekly", 15)


async def test_a_payment_the_bank_is_still_confirming_waits(auth: AuthHarness) -> None:
    """Authorised but not captured: nothing yet, and the student isn't told to pay again."""
    await verified_student(auth)
    made = await checkout(auth)
    gateway(auth).payment_status = "authorized"
    response = await confirm(auth, made, "pay_RzpSlowBank1")
    assert response.status_code == 409
    assert response.json()["code"] == "payment_processing"
    assert await active_entitlements(auth) == 0


async def test_crush_plus_is_one_payment_for_30_days(auth: AuthHarness) -> None:
    """Nothing renews, so nothing needs cancelling. 60 swaps across the 30 days, 15 a week."""
    await verified_student(auth)
    paid = await pay(auth, "crush_plus_monthly", "pay_RzpPlus0001")
    assert (paid["state"], paid["planId"]) == ("paid", "crush_plus_monthly")
    lasts = datetime.fromisoformat(paid["validUntil"]) - datetime.now(UTC)
    assert timedelta(days=29, hours=23) < lasts <= timedelta(days=30)
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert (quota["planId"], quota["allowance"], quota["remaining"]) == (
        "crush_plus_monthly",
        15,
        15,
    )
    plan = (await auth.client.get("/v1/payments/subscription")).json()
    assert (plan["active"], plan["planId"]) == (True, "crush_plus_monthly")


async def test_running_out_mid_plan_is_answered_by_a_pack_of_swaps(auth: AuthHarness) -> None:
    from app.db.models import QuotaPeriod
    from app.modules.likes.service import _period_for_like

    signed = await verified_student(auth)
    await pay(auth, "crush_weekly", "pay_RzpAgain0001")
    period = await _period_for_like(auth.db, uuid.UUID(signed["user"]["id"]), datetime.now(UTC))
    await auth.db.execute(update(QuotaPeriod).where(QuotaPeriod.id == period.id).values(used=15))
    await auth.db.commit()

    refused = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": "again-0001"}
    )
    assert refused.status_code == 409
    assert refused.json()["code"] == "plan_already_active"

    paid = await pay(auth, None, "pay_RzpPack00001", pack_id="swaps_10")
    assert (paid["packId"], paid["swapsAdded"]) == ("swaps_10", 10)
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert (quota["planId"], quota["remaining"], quota["bonus"]) == ("crush_weekly", 10, 10)


async def test_an_invited_students_first_purchase_pays_their_friend(auth: AuthHarness) -> None:
    from app.db.models import User

    inviter = await verified_student(auth)
    buyer = await verified_student(auth)
    await auth.db.execute(
        update(User)
        .where(User.id == uuid.UUID(buyer["user"]["id"]))
        .values(invited_by_id=uuid.UUID(inviter["user"]["id"]))
    )
    await auth.db.commit()
    await pay(auth, "crush_weekly", "pay_RzpInvited01")
    auth.db.expire_all()
    friend = await auth.db.get(User, uuid.UUID(inviter["user"]["id"]))
    assert friend is not None
    assert friend.bonus_swaps > 0


# --- the page and the webhook race each other ----------------------------------------------------


async def test_the_webhook_landing_first_doesnt_refuse_the_pages_confirmation(
    auth: AuthHarness,
) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    payment_id = "pay_RzpRace0001"
    delivered = await deliver(auth, *captured(made["razorpayOrderId"], payment_id), "evt_race_1")
    assert delivered.status_code == 200, delivered.text
    confirmed = await confirm(auth, made, payment_id)
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["state"] == "paid"
    assert await active_entitlements(auth) == 1


async def test_the_webhook_and_the_page_together_grant_one_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    payment_id = "pay_RzpBothAtOnce"
    body, sig = captured(made["razorpayOrderId"], payment_id)
    delivered, confirmed = await asyncio.gather(
        deliver(auth, body, sig, "evt_both_at_once"), confirm(auth, made, payment_id)
    )
    assert delivered.status_code == 200, delivered.text
    assert confirmed.status_code == 200, confirmed.text
    assert await active_entitlements(auth) == 1


async def test_a_redelivered_webhook_grants_nothing_twice(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpTwice001")
    assert (await deliver(auth, body, sig, "evt_twice_1")).json() == {"status": "ok"}
    again = await deliver(auth, body, sig, "evt_twice_1")
    assert again.json() == {"status": "already_processed"}
    assert await active_entitlements(auth) == 1


async def test_an_unsigned_webhook_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, _ = captured(made["razorpayOrderId"], "pay_RzpForged01")
    forged = await deliver(auth, body, "0" * 64, "evt_forged_1")
    assert forged.status_code == 400
    assert forged.json()["code"] == "invalid_signature"
    assert await active_entitlements(auth) == 0


async def test_a_signature_that_is_not_ascii_is_refused_not_a_crash(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, _ = captured(made["razorpayOrderId"], "pay_RzpLatin0001")
    forged = await auth.client.post(
        "/v1/payments/webhook",
        content=body,
        headers=[(b"X-Razorpay-Signature", "é".encode("latin-1"))],
    )
    assert forged.status_code == 400


async def test_a_real_delivery_without_the_event_header_still_grants(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpNoHeader1")
    assert (await deliver(auth, body, sig, None)).json() == {"status": "ok"}
    assert (await deliver(auth, body, sig, None)).json() == {"status": "already_processed"}
    assert await active_entitlements(auth) == 1


async def test_order_paid_after_payment_captured_is_one_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpBothEvents")
    paid = body.replace(b'"payment.captured"', b'"order.paid"')
    await deliver(auth, body, sig, "evt_cap_1")
    await deliver(auth, paid, sign(paid), "evt_paid_1")
    assert await active_entitlements(auth) == 1


async def test_two_copies_of_one_event_at_once_grant_one_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpConcurrent")
    answers = await asyncio.gather(*(deliver(auth, body, sig, "evt_together_1") for _ in range(4)))
    assert sorted(answer.status_code for answer in answers) == [200, 200, 200, 200]
    assert await active_entitlements(auth) == 1


async def test_a_webhook_keeps_no_personal_details(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    body, sig = captured(made["razorpayOrderId"], "pay_RzpPrivate001")
    await deliver(auth, body, sig, "evt_private_1")
    kept = await auth.db.scalar(
        select(PaymentWebhookEvent.payload).where(PaymentWebhookEvent.event_id == "evt_private_1")
    )
    assert kept is not None
    stored = json.dumps(kept)
    for private in ("student@upi", "student@example.com", "+919876543210"):
        assert private not in stored


# --- what the student sees afterwards -------------------------------------------------------------


async def test_an_order_is_only_its_owners_to_see(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    await verified_student(auth)  # someone else, signed in now
    response = await auth.client.get(f"/v1/payments/orders/{made['orderId']}")
    assert response.status_code == 404


async def test_history_lists_payments_with_their_ids(auth: AuthHarness) -> None:
    await verified_student(auth)
    await checkout(auth)  # never paid: not a payment
    await pay(auth, "crush_weekly", "pay_RzpHistory01")
    lines = (await auth.client.get("/v1/payments/history")).json()
    assert [(line["name"], line["state"], line["paymentId"]) for line in lines] == [
        ("Crush", "paid", "pay_RzpHistory01")
    ]
    assert lines[0]["amount"] == PLAN_PRICE


async def test_a_receipt_can_be_sent_again_for_a_paid_order_only(auth: AuthHarness) -> None:
    from app.db.models import OutboxEvent

    await verified_student(auth)
    unpaid = await checkout(auth, None, pack_id="swaps_5")
    refused = await auth.client.post(f"/v1/payments/orders/{unpaid['orderId']}/receipt")
    assert refused.status_code == 409
    paid = await pay(auth, "crush_weekly", "pay_RzpReceipt01")
    sent = await auth.client.post(f"/v1/payments/orders/{paid['orderId']}/receipt")
    assert sent.status_code == 204
    asked = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "payment.receipt_requested")
    )
    assert asked == {"orderId": paid["orderId"]}
