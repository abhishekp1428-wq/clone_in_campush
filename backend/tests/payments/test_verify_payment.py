"""Granting Crush+ only for a payment Razorpay actually signed.

``payment_id`` is a field of the request body, so nothing about its value can
be allowed to decide whether a payment is real. Treating a ``pay_test``/
``pay_demo`` prefix as "simulated" handed a free entitlement to anyone who
typed one, in every environment.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models.billing import Entitlement
from app.db.models.payments import PaymentWebhookEvent
from app.modules.payments.razorpay import GatewayOrder, GatewayPayment
from tests.auth.conftest import AuthHarness, open_harness
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration

# The settings' test-mode default, which the local environment runs on.
KEY_SECRET = "test_razorpay_secret_key_123456789"


class FakeGateway:
    """Razorpay's order endpoint, without the network.

    The real gateway is exercised against Razorpay's own test mode as manual
    work (MW-PAY-02); these tests are about what the server does with the
    answer, so they record the calls instead of making them.
    """

    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []
        self.fail = False
        self.last_order_id: str | None = None
        self.last_amount = 4900

    async def create_order(
        self, *, amount_paise: int, currency: str, receipt: str, notes: dict[str, str]
    ) -> GatewayOrder:
        if self.fail:
            from app.modules.payments.razorpay import RazorpayError

            raise RazorpayError("refused")
        self.created.append(
            {"amount": amount_paise, "currency": currency, "receipt": receipt, "notes": notes}
        )
        self.last_order_id = f"order_{uuid.uuid4().hex[:14]}"
        self.last_amount = amount_paise
        return GatewayOrder(id=self.last_order_id, amount_paise=amount_paise, currency=currency)

    async def fetch_payment(self, payment_id: str) -> GatewayPayment:
        if self.fail or self.last_order_id is None:
            from app.modules.payments.razorpay import RazorpayError

            raise RazorpayError("payment unavailable")
        return GatewayPayment(
            id=payment_id,
            order_id=self.last_order_id,
            amount_paise=self.last_amount,
            currency="INR",
            status="captured",
        )


@pytest.fixture
async def auth(db_engine: AsyncEngine, media_bucket: str) -> AsyncIterator[AuthHarness]:
    """The usual harness, with Razorpay's order endpoint stood in for."""
    async for harness in open_harness(db_engine):
        harness.app.state.payment_gateway = FakeGateway()
        yield harness


def gateway(harness: AuthHarness) -> FakeGateway:
    store: FakeGateway = harness.app.state.payment_gateway
    return store


async def _entitlements(auth: AuthHarness) -> int:
    counted = await auth.db.scalar(select(func.count()).select_from(Entitlement))
    return int(counted or 0)


def _signature(order_id: str, payment_id: str) -> str:
    return hmac.new(
        KEY_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256
    ).hexdigest()


async def _checkout(
    auth: AuthHarness, plan_id: str | None = "crush_weekly", pack_id: str | None = None
) -> dict[str, Any]:
    wanted = {"packId": pack_id} if pack_id else {"planId": plan_id}
    response = await auth.client.post("/v1/payments/checkout", json=wanted)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


@pytest.mark.parametrize("payment_id", ["pay_test_free_plus", "pay_demo_anything"])
async def test_a_made_up_payment_id_does_not_buy_crush_plus(
    auth: AuthHarness, payment_id: str
) -> None:
    await verified_student(auth)
    checkout = await _checkout(auth)
    before = await _entitlements(auth)

    response = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": payment_id,
            "signature": "0" * 64,
            "orderId": checkout["orderId"],
        },
    )

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_signature"
    assert await _entitlements(auth) == before


async def test_a_wrong_signature_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    checkout = await _checkout(auth)
    before = await _entitlements(auth)

    response = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": "pay_RzpReal0001",
            "signature": _signature(checkout["orderId"], "pay_SomeoneElse"),
            "orderId": checkout["orderId"],
        },
    )

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_signature"
    assert await _entitlements(auth) == before


async def test_a_signed_payment_grants_the_plan_on_the_order(auth: AuthHarness) -> None:
    """The entitlement follows the plan the recorded order was created for, not
    anything the client says about it."""
    await verified_student(auth)
    checkout = await _checkout(auth, "crush_weekly")
    payment_id = "pay_RzpReal0002"

    response = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": payment_id,
            "signature": _signature(checkout["orderId"], payment_id),
            "orderId": checkout["orderId"],
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["planId"] == "crush_weekly"

    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert quota["planId"] == "crush_weekly"
    assert quota["allowance"] == 15


async def test_an_unknown_plan_cannot_be_checked_out(auth: AuthHarness) -> None:
    await verified_student(auth)
    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_plus_free"})
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_plan"


async def test_checkout_needs_a_session(auth: AuthHarness) -> None:
    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert response.status_code == 401


# --- the order has to exist at Razorpay --------------------------------------------------------


async def test_the_order_is_created_at_razorpay_before_checkout_opens(
    auth: AuthHarness,
) -> None:
    """A payment against an id Razorpay never issued cannot be captured, and is
    refunded: the order is created there first, for the plan's own price."""
    await verified_student(auth)
    checkout = await _checkout(auth, "crush_weekly")

    [call] = gateway(auth).created
    assert call["amount"] == 4900
    assert call["currency"] == "INR"
    assert call["notes"] == {"plan_id": "crush_weekly"}
    # The id handed to Checkout is the one Razorpay returned.
    assert checkout["orderId"].startswith("order_")
    assert checkout["amount"] == 4900


async def test_checkout_fails_loudly_when_razorpay_refuses(auth: AuthHarness) -> None:
    await verified_student(auth)
    gateway(auth).fail = True

    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert response.status_code == 503
    assert response.json()["code"] == "payment_provider_unavailable"


async def _pay(
    auth: AuthHarness, plan_id: str | None, payment_id: str, pack_id: str | None = None
) -> dict[str, Any]:
    checkout = await _checkout(auth, plan_id, pack_id)
    response = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": payment_id,
            "signature": _signature(checkout["orderId"], payment_id),
            "orderId": checkout["orderId"],
        },
    )
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_crush_plus_is_one_payment_for_30_days(auth: AuthHarness) -> None:
    """A Razorpay order like Crush's, not a subscription: nothing renews, so
    nothing needs cancelling. 60 swaps across the 30 days, 15 a week."""
    from datetime import UTC, datetime, timedelta

    await verified_student(auth)
    checkout = await _checkout(auth, "crush_plus_monthly")
    assert checkout["subscriptionId"] is None
    [call] = gateway(auth).created
    assert (call["amount"], call["notes"]) == (9900, {"plan_id": "crush_plus_monthly"})

    payment_id = "pay_RzpPlus0001"
    response = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": payment_id,
            "signature": _signature(checkout["orderId"], payment_id),
            "orderId": checkout["orderId"],
        },
    )
    assert response.status_code == 200, response.text
    paid = response.json()
    assert paid["planId"] == "crush_plus_monthly"
    lasts = datetime.fromisoformat(paid["validUntil"]) - datetime.now(UTC)
    assert timedelta(days=29, hours=23) < lasts <= timedelta(days=30)

    # The payment buys thirty days; the swaps inside it arrive fifteen a week,
    # so what a student holds right now is a week's worth.
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert (quota["planId"], quota["allowance"], quota["remaining"]) == (
        "crush_plus_monthly",
        15,
        15,
    )


async def test_running_out_mid_plan_is_answered_by_a_pack_of_swaps(auth: AuthHarness) -> None:
    """Out of swaps mid-week, a student used to buy the whole plan again, which
    charges a week's price for a handful of swaps and quietly restarts the week.
    Now the plan is refused and a pack is the answer — and what it adds survives
    the plan it was bought during."""
    from datetime import UTC, datetime

    from sqlalchemy import update

    from app.db.models import QuotaPeriod
    from app.modules.likes.service import _period_for_like

    signed = await verified_student(auth)
    await _pay(auth, "crush_weekly", "pay_RzpAgain0001")
    period = await _period_for_like(auth.db, uuid.UUID(signed["user"]["id"]), datetime.now(UTC))
    await auth.db.execute(update(QuotaPeriod).where(QuotaPeriod.id == period.id).values(used=15))
    await auth.db.commit()
    assert (await auth.client.get("/v1/me/like-quota")).json()["remaining"] == 0

    refused = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert refused.status_code == 409
    assert refused.json()["code"] == "plan_already_active"

    paid = await _pay(auth, None, "pay_RzpPack00001", pack_id="swaps_10")
    assert paid["packId"] == "swaps_10"
    assert paid["swapsAdded"] == 10

    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert (quota["planId"], quota["remaining"], quota["bonus"]) == ("crush_weekly", 10, 10)


# --- the webhook and the browser race each other -----------------------------------------------

# The settings' test-mode default, which Razorpay signs webhooks with here.
WEBHOOK_SECRET = "test_razorpay_webhook_secret_123456789"


def _sign(body: bytes) -> str:
    return hmac.new(WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()


def _captured(
    order_id: str, payment_id: str, *, amount: int = 4900, currency: str = "INR"
) -> tuple[bytes, str]:
    """A signed `payment.captured` webhook, field for field as Razorpay documents it.

    The body has no event id at any level: Razorpay sends that in the
    `x-razorpay-event-id` header, which `_deliver` adds. This fixture once put an
    `id` in the body, which matched the handler and no real delivery, so the
    suite passed while every real webhook was refused.
    """
    body = json.dumps(
        {
            "entity": "event",
            "account_id": "acc_BFQ7uQEaa7j2z7",
            "event": "payment.captured",
            "contains": ["payment"],
            "payload": {
                "payment": {
                    "entity": {
                        "id": payment_id,
                        "entity": "payment",
                        "amount": amount,
                        "currency": currency,
                        "status": "captured",
                        "order_id": order_id,
                        "method": "upi",
                        "vpa": "student@upi",
                        "email": "student@example.com",
                        "contact": "+919876543210",
                    }
                }
            },
            "created_at": 1567674606,
        }
    ).encode()
    return body, _sign(body)


async def _deliver(
    auth: AuthHarness, body: bytes, signature: str, event_id: str | None = "evt_default"
) -> Any:
    headers = {"X-Razorpay-Signature": signature, "Content-Type": "application/json"}
    if event_id is not None:
        headers["x-razorpay-event-id"] = event_id
    # Razorpay's servers aren't a browser: no Origin and no session cookie, so
    # anything that needs either would refuse them, and this has to as well.
    request = auth.client.build_request(
        "POST", "/v1/payments/webhook", content=body, headers=headers
    )
    for browser_only in ("origin", "cookie"):
        request.headers.pop(browser_only, None)
    return await auth.client.send(request)


async def _active_entitlements(auth: AuthHarness) -> int:
    counted = await auth.db.scalar(
        select(func.count()).select_from(Entitlement).where(Entitlement.revoked_at.is_(None))
    )
    return int(counted or 0)


async def test_the_webhook_landing_first_does_not_refuse_the_students_confirmation(
    auth: AuthHarness,
) -> None:
    """Razorpay delivers `payment.captured` to the server and the payment to the
    browser at the same moment, and the webhook often wins. The student's own
    confirmation that follows is for the same payment, so it has to succeed —
    not answer "already verified with another payment" to someone who just paid.
    """
    await verified_student(auth)
    checkout = await _checkout(auth)
    payment_id = "pay_RzpRace0001"

    delivered = await _deliver(auth, *_captured(checkout["orderId"], payment_id), "evt_race_1")
    assert delivered.status_code == 200, delivered.text

    confirmed = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": payment_id,
            "signature": _signature(checkout["orderId"], payment_id),
            "orderId": checkout["orderId"],
        },
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["planId"] == "crush_weekly"
    # One payment, one plan.
    assert await _active_entitlements(auth) == 1


async def test_a_redelivered_webhook_grants_nothing_twice(auth: AuthHarness) -> None:
    """Razorpay retries a webhook it isn't sure arrived; the second delivery is
    recognised by its event id and changes nothing."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpTwice001")

    first = await _deliver(auth, body, signature, "evt_twice_1")
    second = await _deliver(auth, body, signature, "evt_twice_1")

    assert first.json() == {"status": "ok"}
    assert second.json() == {"status": "already_processed"}
    assert await _active_entitlements(auth) == 1
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert quota["planId"] == "crush_weekly"


async def test_an_unsigned_webhook_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, _ = _captured(checkout["orderId"], "pay_RzpForged01")

    forged = await _deliver(auth, body, "0" * 64, "evt_forged_1")

    assert forged.status_code == 400
    assert forged.json()["code"] == "invalid_signature"
    assert await _active_entitlements(auth) == 0


async def test_a_signature_that_is_not_ascii_is_refused_not_a_crash(auth: AuthHarness) -> None:
    """Anyone can send anything to a public URL. `compare_digest` raises on a
    non-ASCII string, which would answer 500, and that looks like an outage."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, _ = _captured(checkout["orderId"], "pay_RzpLatin0001")

    forged = await auth.client.post(
        "/v1/payments/webhook",
        content=body,
        headers=[(b"X-Razorpay-Signature", "é".encode("latin-1"))],
    )

    assert forged.status_code == 400
    assert forged.json()["code"] == "invalid_signature"


async def test_a_real_delivery_without_the_event_header_still_grants(auth: AuthHarness) -> None:
    """A signed event is genuine whatever else is missing. Refusing it would cost
    a student their plan and, after 24 hours of refusals, the webhook itself:
    Razorpay turns off a webhook that keeps failing."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpNoHeader1")

    first = await _deliver(auth, body, signature, None)
    second = await _deliver(auth, body, signature, None)

    assert first.json() == {"status": "ok"}
    assert second.json() == {"status": "already_processed"}
    assert await _active_entitlements(auth) == 1


async def test_a_payment_for_the_wrong_amount_grants_nothing(auth: AuthHarness) -> None:
    """The same check the student's own confirmation makes. It is still answered
    with a 200: the event was received, and a retry can't change the amount."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpShort0001", amount=100)

    delivered = await _deliver(auth, body, signature, "evt_short_1")

    assert delivered.status_code == 200, delivered.text
    assert await _active_entitlements(auth) == 0


async def test_order_paid_after_payment_captured_is_one_plan(auth: AuthHarness) -> None:
    """One capture fires both events, under different event ids, in either order."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpBothEvents")
    paid = body.replace(b'"payment.captured"', b'"order.paid"')

    await _deliver(auth, body, signature, "evt_cap_1")
    await _deliver(auth, paid, _sign(paid), "evt_paid_1")

    assert await _active_entitlements(auth) == 1


async def test_two_copies_of_one_event_at_once_grant_one_plan(auth: AuthHarness) -> None:
    """Delivery is at least once, so two copies can land together. Neither may
    fail with a duplicate key, because a failure tells Razorpay to retry."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpConcurrent")

    answers = await asyncio.gather(
        *(_deliver(auth, body, signature, "evt_together_1") for _ in range(4))
    )

    assert sorted(answer.status_code for answer in answers) == [200, 200, 200, 200]
    assert await _active_entitlements(auth) == 1


async def test_the_webhook_and_the_confirmation_together_grant_one_plan(
    auth: AuthHarness,
) -> None:
    """Razorpay tells both at the same moment. Without a lock on the order, each
    sees it unpaid, each replaces the plans it can see, and the student holds two."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    payment_id = "pay_RzpBothAtOnce"
    body, signature = _captured(checkout["orderId"], payment_id)

    delivered, confirmed = await asyncio.gather(
        _deliver(auth, body, signature, "evt_both_at_once"),
        auth.client.post(
            "/v1/payments/verify",
            json={
                "paymentId": payment_id,
                "signature": _signature(checkout["orderId"], payment_id),
                "orderId": checkout["orderId"],
            },
        ),
    )

    assert delivered.status_code == 200, delivered.text
    assert confirmed.status_code == 200, confirmed.text
    assert await _active_entitlements(auth) == 1


async def test_a_webhook_keeps_no_personal_details(auth: AuthHarness) -> None:
    """The event carries the student's phone, UPI id and email. The audit row
    needs none of them, and what isn't kept can't leak."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, signature = _captured(checkout["orderId"], "pay_RzpPrivate001")

    await _deliver(auth, body, signature, "evt_private_1")

    kept = await auth.db.scalar(
        select(PaymentWebhookEvent.payload).where(PaymentWebhookEvent.event_id == "evt_private_1")
    )
    assert kept is not None
    assert kept["payment_id"] == "pay_RzpPrivate001"
    stored = json.dumps(kept)
    for private in ("student@upi", "student@example.com", "+919876543210"):
        assert private not in stored


# --- Checkout's redirect mode, which the Android app uses -------------------------------------


async def _callback(auth: AuthHarness, form: dict[str, str]) -> Any:
    """Razorpay's cross-site form POST. A Lax session cookie doesn't travel with
    it, so it is sent with none."""
    auth.client.cookies.clear()
    return await auth.client.post(
        "/v1/payments/callback", data=form, headers={"Origin": "https://api.razorpay.com"}
    )


async def test_a_signed_redirect_grants_the_plan_without_a_session(auth: AuthHarness) -> None:
    """In the app, Razorpay walks the student to their bank and back, then posts
    the signed result here. The plan goes to the order's owner — the signature,
    not a cookie, is what proves it — and the student lands on their plan page."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    payment_id = "pay_RzpRedirect01"

    response = await _callback(
        auth,
        {
            "razorpay_payment_id": payment_id,
            "razorpay_order_id": checkout["orderId"],
            "razorpay_signature": _signature(checkout["orderId"], payment_id),
        },
    )

    assert response.status_code == 303
    assert response.headers["location"] == "/plan?payment=success"
    assert await _active_entitlements(auth) == 1


async def test_a_forged_redirect_grants_nothing(auth: AuthHarness) -> None:
    await verified_student(auth)
    checkout = await _checkout(auth)

    response = await _callback(
        auth,
        {
            "razorpay_payment_id": "pay_RzpForged02",
            "razorpay_order_id": checkout["orderId"],
            "razorpay_signature": "0" * 64,
        },
    )

    assert response.status_code == 303
    assert response.headers["location"].startswith("/plan?payment=failed")
    assert await _active_entitlements(auth) == 0


async def test_a_refused_payment_comes_back_with_a_reason_code(auth: AuthHarness) -> None:
    """The bank's refusal as a code the Plan page words: a URL anyone can send
    never puts its own text on our page (SEC-029)."""
    await verified_student(auth)
    await _checkout(auth)

    response = await _callback(
        auth,
        {
            "error[code]": "BAD_REQUEST_ERROR",
            "error[description]": "Declined by the bank",
            "error[source]": "bank",
            "error[reason]": "payment_failed",
        },
    )

    assert response.status_code == 303
    assert response.headers["location"] == "/plan?payment=failed&reason=declined"
    assert await _active_entitlements(auth) == 0


async def test_the_redirect_after_the_webhook_is_still_a_success(auth: AuthHarness) -> None:
    """The webhook and the redirect report the same payment; whichever is second
    finds it already granted and says so, rather than calling it a failure."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    payment_id = "pay_RzpBoth00001"
    await _deliver(auth, *_captured(checkout["orderId"], payment_id), "evt_both_1")

    response = await _callback(
        auth,
        {
            "razorpay_payment_id": payment_id,
            "razorpay_order_id": checkout["orderId"],
            "razorpay_signature": _signature(checkout["orderId"], payment_id),
        },
    )

    assert response.headers["location"] == "/plan?payment=success"
    assert await _active_entitlements(auth) == 1


async def test_an_invited_students_first_purchase_pays_their_friend(auth: AuthHarness) -> None:
    """Through the real payment path: the verified purchase is what pays out."""
    from sqlalchemy import update

    from app.db.models import User

    inviter = await verified_student(auth)
    auth.client.cookies.clear()
    buyer = await verified_student(auth)
    await auth.db.execute(
        update(User)
        .where(User.id == uuid.UUID(buyer["user"]["id"]))
        .values(invited_by_id=uuid.UUID(inviter["user"]["id"]))
    )
    await auth.db.commit()

    await _pay(auth, "crush_plus_monthly", "pay_RzpInvite001")
    assert (await auth.client.get("/v1/me/like-quota")).json()["bonus"] == 5
    balance = await auth.db.scalar(
        select(User.bonus_swaps)
        .where(User.id == uuid.UUID(inviter["user"]["id"]))
        .execution_options(populate_existing=True)
    )
    assert balance == 10
