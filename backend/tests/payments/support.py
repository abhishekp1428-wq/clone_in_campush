"""Shared by the payment tests: Razorpay without the network, and the steps a
payment takes (checkout in the app, the payment page, Razorpay's webhook)."""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, update

from app.db.models import Entitlement, PaymentOrder, User
from app.modules.payments.razorpay import (
    GatewayOrder,
    GatewayPayment,
    GatewayRefund,
    RazorpayError,
)
from tests.auth.conftest import AuthHarness

# The settings' test-mode defaults, which "Razorpay" signs with here.
KEY_SECRET = "test_razorpay_secret_key_123456789"
WEBHOOK_SECRET = "test_razorpay_webhook_secret_123456789"
PLAN_PRICE = 4900
PLUS_PRICE = 9900
PACK = "swaps_5"
PACK_PRICE = 1900


class FakeGateway:
    """Razorpay's API, recorded instead of called.

    The real gateway is exercised against Razorpay's own test mode by hand
    (MW-PAY-02); these tests are about what the server does with its answers.
    """

    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []
        self.fail = False
        self.last_order_id: str | None = None
        self.last_amount = PLAN_PRICE
        #: What fetch_payment reports a payment's status as.
        self.payment_status = "captured"
        #: Each order's payments, for the reconciler.
        self.order_ledger: dict[str, list[GatewayPayment]] = {}
        #: Refunds asked for: payment id -> amount.
        self.refunded: dict[str, int] = {}
        #: Refuse refunds (Razorpay's error code), or fail to answer (None).
        self.refund_refusal: str | None = ""
        self.refund_status = "processed"

    async def create_order(
        self, *, amount_paise: int, currency: str, receipt: str, notes: dict[str, str]
    ) -> GatewayOrder:
        if self.fail:
            raise RazorpayError("refused")
        self.created.append(
            {"amount": amount_paise, "currency": currency, "receipt": receipt, "notes": notes}
        )
        self.last_order_id = f"order_{uuid.uuid4().hex[:14]}"
        self.last_amount = amount_paise
        return GatewayOrder(id=self.last_order_id, amount_paise=amount_paise, currency=currency)

    async def fetch_payment(self, payment_id: str) -> GatewayPayment:
        if self.fail or self.last_order_id is None:
            raise RazorpayError("payment unavailable")
        return GatewayPayment(
            id=payment_id,
            order_id=self.last_order_id,
            amount_paise=self.last_amount,
            currency="INR",
            status=self.payment_status,
        )

    async def order_payments(self, order_id: str) -> list[GatewayPayment]:
        if self.fail:
            raise RazorpayError("Razorpay is away")
        return self.order_ledger.get(order_id, [])

    async def refund(self, payment_id: str, *, amount_paise: int, receipt: str) -> GatewayRefund:
        if self.refund_refusal is None:
            raise RazorpayError("Razorpay could not be reached")
        if self.refund_refusal:
            raise RazorpayError("refused", code=self.refund_refusal)
        if payment_id in self.refunded:
            raise RazorpayError("too much", code="BAD_REQUEST_ERROR")
        self.refunded[payment_id] = amount_paise
        return GatewayRefund(
            id=f"rfnd_{uuid.uuid4().hex[:12]}",
            payment_id=payment_id,
            amount_paise=amount_paise,
            status=self.refund_status,
        )

    async def payment_refunds(self, payment_id: str) -> list[GatewayRefund]:
        if payment_id not in self.refunded:
            return []
        return [
            GatewayRefund(
                id=f"rfnd_seen_{payment_id[-6:]}",
                payment_id=payment_id,
                amount_paise=self.refunded[payment_id],
                status="processed",
            )
        ]


def gateway(auth: AuthHarness) -> FakeGateway:
    fake: FakeGateway = auth.app.state.payment_gateway
    return fake


def signature(order_id: str, payment_id: str) -> str:
    """Razorpay's checkout signature for a payment on an order."""
    return hmac.new(
        KEY_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256
    ).hexdigest()


def sign(body: bytes) -> str:
    return hmac.new(WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()


def token_of(pay_url: str) -> str:
    """The link's token, from its fragment (``…#t=<token>``)."""
    fragment = pay_url.partition("#")[2]
    assert fragment.startswith("t="), pay_url
    return fragment[2:]


async def checkout(
    auth: AuthHarness,
    plan_id: str | None = "crush_weekly",
    pack_id: str | None = None,
    key: str | None = None,
) -> dict[str, Any]:
    """Starts a checkout in the app. Adds what the page and Razorpay would know:
    the link's token and Razorpay's order id."""
    wanted: dict[str, Any] = {"packId": pack_id} if pack_id else {"planId": plan_id}
    wanted["idempotencyKey"] = key or uuid.uuid4().hex
    response = await auth.client.post("/v1/payments/checkout", json=wanted)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    body["token"] = token_of(body["payUrl"])
    row = await auth.db.scalar(
        select(PaymentOrder.razorpay_order_id)
        .where(PaymentOrder.id == uuid.UUID(body["orderId"]))
        .execution_options(populate_existing=True)
    )
    body["razorpayOrderId"] = row
    return body


async def page(auth: AuthHarness, path: str, **body: Any) -> Any:
    """A call from the payment page: no session, the page's own origin."""
    settings = auth.app.state.settings
    request = auth.client.build_request(
        "POST",
        f"/v1/payments/handoff/{path}",
        json=body,
        headers={"Origin": settings.payment_page_origin},
    )
    request.headers.pop("cookie", None)
    return await auth.client.send(request)


async def confirm(
    auth: AuthHarness, made: dict[str, Any], payment_id: str, sig: str | None = None
) -> Any:
    """The payment page reporting what Razorpay's checkout handed it."""
    return await page(
        auth,
        "confirm",
        token=made["token"],
        paymentId=payment_id,
        signature=sig if sig is not None else signature(made["razorpayOrderId"], payment_id),
    )


async def status(auth: AuthHarness, order_id: str) -> dict[str, Any]:
    response = await auth.client.get(f"/v1/payments/orders/{order_id}")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def pay(
    auth: AuthHarness, plan_id: str | None, payment_id: str, pack_id: str | None = None
) -> dict[str, Any]:
    """Checkout, pay on the page, and return where the order stands."""
    made = await checkout(auth, plan_id, pack_id)
    confirmed = await confirm(auth, made, payment_id)
    assert confirmed.status_code == 200, confirmed.text
    return await status(auth, made["orderId"])


def captured(
    order_id: str, payment_id: str, *, amount: int = PLAN_PRICE, currency: str = "INR"
) -> tuple[bytes, str]:
    """A signed `payment.captured` webhook, field for field as Razorpay sends it.

    The body has no event id at any level: Razorpay sends that in the
    `x-razorpay-event-id` header, which `deliver` adds.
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
    return body, sign(body)


def event(name: str, payload: dict[str, Any]) -> tuple[bytes, str]:
    body = json.dumps({"entity": "event", "event": name, "payload": payload}).encode()
    return body, sign(body)


def refund_event(
    order_id: str,
    payment_id: str,
    *,
    amount: int,
    refunded: int,
    full: bool,
    refund_id: str | None = None,
    name: str = "refund.processed",
) -> tuple[bytes, str]:
    return event(
        name,
        {
            "refund": {
                "entity": {
                    "id": refund_id or f"rfnd_{uuid.uuid4().hex[:10]}",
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


async def deliver(
    auth: AuthHarness, body: bytes, sig: str, event_id: str | None = "evt_default"
) -> Any:
    """Razorpay calling the webhook: no Origin and no session cookie."""
    headers = {"X-Razorpay-Signature": sig, "Content-Type": "application/json"}
    if event_id is not None:
        headers["x-razorpay-event-id"] = event_id
    request = auth.client.build_request(
        "POST", "/v1/payments/webhook", content=body, headers=headers
    )
    for browser_only in ("origin", "cookie"):
        request.headers.pop(browser_only, None)
    return await auth.client.send(request)


async def paid_by_webhook(
    auth: AuthHarness,
    *,
    plan_id: str | None = None,
    pack_id: str | None = None,
    amount: int,
) -> tuple[dict[str, Any], str]:
    made = await checkout(auth, plan_id, pack_id)
    payment_id = f"pay_{uuid.uuid4().hex[:12]}"
    body, sig = captured(made["razorpayOrderId"], payment_id, amount=amount)
    response = await deliver(auth, body, sig, f"evt_{uuid.uuid4().hex[:10]}")
    assert response.status_code == 200, response.text
    return made, payment_id


async def active_entitlements(auth: AuthHarness) -> int:
    auth.db.expire_all()
    counted = await auth.db.scalar(
        select(func.count())
        .select_from(Entitlement)
        .where(Entitlement.revoked_at.is_(None), Entitlement.valid_until > datetime.now(UTC))
    )
    return int(counted or 0)


async def bonus(auth: AuthHarness) -> int:
    auth.db.expire_all()
    balance = await auth.db.scalar(select(func.sum(User.bonus_swaps)))
    return int(balance or 0)


async def order_row(auth: AuthHarness, order_id: str) -> PaymentOrder:
    auth.db.expire_all()
    order = await auth.db.get(PaymentOrder, uuid.UUID(order_id))
    assert order is not None
    return order


async def stale(auth: AuthHarness, order_id: str) -> None:
    """Makes an order old enough for the reconciler to ask about it."""
    await auth.db.execute(
        update(PaymentOrder)
        .where(PaymentOrder.id == uuid.UUID(order_id))
        .values(created_at=datetime.now(UTC) - timedelta(minutes=45))
    )
    await auth.db.commit()
