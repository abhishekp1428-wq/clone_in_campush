"""Granting Crush+ only for a payment Razorpay actually signed.

``payment_id`` is a field of the request body, so nothing about its value can
be allowed to decide whether a payment is real. Treating a ``pay_test``/
``pay_demo`` prefix as "simulated" handed a free entitlement to anyone who
typed one, in every environment.
"""

from __future__ import annotations

import hashlib
import hmac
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
        return GatewayOrder(
            id=self.last_order_id, amount_paise=amount_paise, currency=currency
        )

    async def fetch_payment(self, payment_id: str) -> GatewayPayment:
        if self.fail or self.last_order_id is None:
            from app.modules.payments.razorpay import RazorpayError
            raise RazorpayError("payment unavailable")
        return GatewayPayment(
            id=payment_id,
            order_id=self.last_order_id,
            amount_paise=2900,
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


async def _checkout(auth: AuthHarness, plan_id: str = "crush_plus_weekly") -> dict[str, Any]:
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
    checkout = await _checkout(auth, "crush_plus_weekly")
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
    assert response.json()["planId"] == "crush_plus_weekly"

    quota = (await auth.client.get("/v1/me/like-quota")).json()
    assert quota["planId"] == "crush_plus_weekly"
    assert quota["allowance"] == 25


async def test_an_unknown_plan_cannot_be_checked_out(auth: AuthHarness) -> None:
    await verified_student(auth)
    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_plus_free"})
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_plan"


async def test_checkout_needs_a_session(auth: AuthHarness) -> None:
    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_plus_weekly"})
    assert response.status_code == 401


# --- the order has to exist at Razorpay --------------------------------------------------------


async def test_the_order_is_created_at_razorpay_before_checkout_opens(
    auth: AuthHarness,
) -> None:
    """A payment against an id Razorpay never issued cannot be captured, and is
    refunded: the order is created there first, for the plan's own price."""
    await verified_student(auth)
    checkout = await _checkout(auth, "crush_plus_weekly")

    [call] = gateway(auth).created
    assert call["amount"] == 2900
    assert call["currency"] == "INR"
    assert call["notes"] == {"plan_id": "crush_plus_weekly"}
    # The id handed to Checkout is the one Razorpay returned.
    assert checkout["orderId"].startswith("order_")
    assert checkout["amount"] == 2900


async def test_checkout_fails_loudly_when_razorpay_refuses(auth: AuthHarness) -> None:
    await verified_student(auth)
    gateway(auth).fail = True

    response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_plus_weekly"})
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
