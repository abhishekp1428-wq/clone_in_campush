"""Granting Crush+ only for a payment Razorpay actually signed.

``payment_id`` is a field of the request body, so nothing about its value can
be allowed to decide whether a payment is real. Treating a ``pay_test``/
``pay_demo`` prefix as "simulated" handed a free entitlement to anyone who
typed one, in every environment.
"""

from __future__ import annotations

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
        return GatewayOrder(id=self.last_order_id, amount_paise=amount_paise, currency=currency)

    async def fetch_payment(self, payment_id: str) -> GatewayPayment:
        if self.fail or self.last_order_id is None:
            from app.modules.payments.razorpay import RazorpayError

            raise RazorpayError("payment unavailable")
        return GatewayPayment(
            id=payment_id,
            order_id=self.last_order_id,
            amount_paise=4900,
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


async def _checkout(auth: AuthHarness, plan_id: str = "crush_weekly") -> dict[str, Any]:
    response = await auth.client.post("/v1/payments/checkout", json={"planId": plan_id})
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


async def test_the_monthly_plan_is_refused_until_it_can_be_billed(
    auth: AuthHarness,
) -> None:
    """A recurring plan needs a Razorpay subscription created against a plan in
    their dashboard (MW-044). Until that exists, taking the money would leave a
    subscription nobody can bill or cancel, so checkout refuses it."""
    await verified_student(auth)
    response = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_plus_monthly"}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "plan_not_purchasable"
    # And nothing was created at Razorpay for it.
    assert gateway(auth).created == []


# --- the webhook and the browser race each other -----------------------------------------------

# The settings' test-mode default, which Razorpay signs webhooks with here.
WEBHOOK_SECRET = "test_razorpay_webhook_secret_123456789"


def _captured(event_id: str, order_id: str, payment_id: str) -> tuple[bytes, str]:
    """A signed `payment.captured` webhook, as Razorpay sends it."""
    body = json.dumps(
        {
            "id": event_id,
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": payment_id,
                        "order_id": order_id,
                        "amount": 4900,
                        "currency": "INR",
                        "status": "captured",
                    }
                }
            },
        }
    ).encode()
    signature = hmac.new(WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()
    return body, signature


async def _deliver(auth: AuthHarness, body: bytes, signature: str) -> Any:
    return await auth.client.post(
        "/v1/payments/webhook",
        content=body,
        headers={"X-Razorpay-Signature": signature, "Content-Type": "application/json"},
    )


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

    delivered = await _deliver(auth, *_captured("evt_race_1", checkout["orderId"], payment_id))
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
    body, signature = _captured("evt_twice_1", checkout["orderId"], "pay_RzpTwice001")

    first = await _deliver(auth, body, signature)
    second = await _deliver(auth, body, signature)

    assert first.json() == {"status": "ok"}
    assert second.json() == {"status": "already_processed"}
    assert await _active_entitlements(auth) == 1
    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert quota["planId"] == "crush_weekly"


async def test_an_unsigned_webhook_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    checkout = await _checkout(auth)
    body, _ = _captured("evt_forged_1", checkout["orderId"], "pay_RzpForged01")

    forged = await _deliver(auth, body, "0" * 64)

    assert forged.status_code == 400
    assert forged.json()["code"] == "invalid_signature"
    assert await _active_entitlements(auth) == 0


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


async def test_a_refused_payment_comes_back_with_the_banks_reason(auth: AuthHarness) -> None:
    await verified_student(auth)
    await _checkout(auth)

    response = await _callback(
        auth,
        {"error[code]": "BAD_REQUEST_ERROR", "error[description]": "Declined by the bank"},
    )

    assert response.status_code == 303
    assert response.headers["location"] == "/plan?payment=failed&reason=Declined+by+the+bank"
    assert await _active_entitlements(auth) == 0


async def test_the_redirect_after_the_webhook_is_still_a_success(auth: AuthHarness) -> None:
    """The webhook and the redirect report the same payment; whichever is second
    finds it already granted and says so, rather than calling it a failure."""
    await verified_student(auth)
    checkout = await _checkout(auth)
    payment_id = "pay_RzpBoth00001"
    await _deliver(auth, *_captured("evt_both_1", checkout["orderId"], payment_id))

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
