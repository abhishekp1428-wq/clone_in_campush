"""What can't be bought around, and the one confirmation email per payment.

- On a deployed server's test keys only the listed testers can check out
  (Razorpay's test cards are public: anyone else would get a plan for nothing).
- Checkout and confirmation are rate limited per student.
- An idempotency key can't be replayed for a different plan.
- A lower plan can't cut a better one short.
- The webhook reads nothing large before checking the signature.
- The redirect back from Razorpay can't put made-up words into the app.
- A confirmed payment sends one receipt, however often the event is delivered.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import func, select

from app.core.config import AppEnv, Settings
from app.db.models import OutboxEvent
from app.db.models.payments import PaymentOrder
from app.modules.payments import receipts
from app.modules.payments.router import failure_code
from tests.auth.conftest import AuthHarness, CapturingSender
from tests.payments.test_verify_payment import (  # noqa: F401 (the fixture)
    _checkout,
    _pay,
    auth,
    gateway,
)
from tests.profiles.conftest import verified_student


def _settings(**values: Any) -> Settings:
    return Settings.model_construct(**values)


# --- who can pay --------------------------------------------------------------------------------


def test_test_keys_open_checkout_only_to_testers() -> None:
    staging = _settings(
        app_env=AppEnv.STAGING,
        razorpay_key_id="rzp_test_abc",
        payment_testers=["tester@college.edu"],
    )
    assert staging.checkout_open_to("Tester@College.edu ")
    assert not staging.checkout_open_to("student@college.edu")


def test_a_whole_campus_can_be_listed_at_once() -> None:
    """Typing sixty addresses by hand, and editing the file again whenever
    somebody joins, is how a pilot ends up with the list switched off instead.
    A domain says what is meant: everyone who can sign in at all."""
    staging = _settings(
        app_env=AppEnv.STAGING,
        razorpay_key_id="rzp_test_abc",
        payment_testers=["@mitsgwl.ac.in"],
    )
    assert staging.checkout_open_to("Rahul@MitsGwl.ac.in ")
    assert not staging.checkout_open_to("someone@gmail.com")
    # A near miss is a different domain, not a prefix of this one.
    assert not staging.checkout_open_to("someone@evil-mitsgwl.ac.in")
    assert not staging.checkout_open_to("someone@sub.mitsgwl.ac.in")
    assert not staging.checkout_open_to("mitsgwl.ac.in")


def test_a_domain_and_single_addresses_live_side_by_side() -> None:
    staging = _settings(
        app_env=AppEnv.STAGING,
        razorpay_key_id="rzp_test_abc",
        payment_testers=["@mitsgwl.ac.in", "reviewer@sixsevnsocials.com"],
    )
    assert staging.checkout_open_to("rahul@mitsgwl.ac.in")
    assert staging.checkout_open_to("reviewer@sixsevnsocials.com")
    assert not staging.checkout_open_to("other@sixsevnsocials.com")


def test_live_keys_and_local_development_are_open_to_everyone() -> None:
    live = _settings(app_env=AppEnv.PRODUCTION, razorpay_key_id="rzp_live_abc", payment_testers=[])
    local = _settings(app_env=AppEnv.LOCAL, razorpay_key_id="rzp_test_abc", payment_testers=[])
    assert live.checkout_open_to("anyone@college.edu")
    assert local.checkout_open_to("anyone@college.edu")


def test_the_testers_list_is_read_from_the_environment() -> None:
    parsed = Settings._parse_testers(" A@x.edu, b@Y.edu ,,")
    assert parsed == ["a@x.edu", "b@y.edu"]


async def test_a_reviewer_may_pay_on_test_keys_without_being_listed(
    auth: AuthHarness,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A payment gateway's reviewer is here to watch a payment happen. Told
    "payments open soon", they would report the integration as broken."""
    from app.modules.auth import reviewer
    from tests.conftest import TEST_AUTH_SECRET

    monkeypatch.setattr(Settings, "checkout_open_to", lambda self, email: False)
    await verified_student(auth)
    email = (await auth.client.get("/v1/me")).json()["email"]

    # Without a grant, the gate holds.
    refused = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert refused.status_code == 409

    await reviewer.grant(
        auth.db,
        email=email,
        college_slug="test-college",
        operator="ops@example.edu",
        secret=TEST_AUTH_SECRET,
        days=7,
        note="Razorpay activation review",
    )
    await auth.db.commit()

    opened = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert opened.status_code == 200, opened.text
    assert opened.json()["orderId"]  # a real Razorpay order was opened for them


async def test_a_revoked_reviewer_cannot_pay_either(
    auth: AuthHarness,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.auth import reviewer
    from tests.conftest import TEST_AUTH_SECRET

    monkeypatch.setattr(Settings, "checkout_open_to", lambda self, email: False)
    await verified_student(auth)
    email = (await auth.client.get("/v1/me")).json()["email"]
    await reviewer.grant(
        auth.db,
        email=email,
        college_slug="test-college",
        operator="ops@example.edu",
        secret=TEST_AUTH_SECRET,
        days=7,
    )
    await reviewer.revoke(auth.db, email)
    await auth.db.commit()

    refused = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert refused.status_code == 409
    assert refused.json()["code"] == "payments_not_open"


async def test_a_student_not_on_the_list_is_told_payments_arent_open(
    auth: AuthHarness,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(Settings, "checkout_open_to", lambda self, email: False)
    await verified_student(auth)
    refused = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert refused.status_code == 409
    assert refused.json()["code"] == "payments_not_open"
    assert gateway(auth).created == []  # nothing was opened at Razorpay


# --- abuse --------------------------------------------------------------------------------------


async def test_checkout_is_rate_limited(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    for _ in range(20):
        response = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
        assert response.status_code == 200, response.text
    limited = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert limited.status_code == 429


async def test_confirmation_is_rate_limited(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    checkout = await _checkout(auth)
    for _ in range(40):
        response = await auth.client.post(
            "/v1/payments/verify",
            json={"paymentId": "pay_x", "signature": "0" * 64, "orderId": checkout["orderId"]},
        )
        assert response.status_code == 400
    limited = await auth.client.post(
        "/v1/payments/verify",
        json={"paymentId": "pay_x", "signature": "0" * 64, "orderId": checkout["orderId"]},
    )
    assert limited.status_code == 429


async def test_a_checkout_key_cant_be_replayed_for_another_plan(
    auth: AuthHarness,  # noqa: F811
) -> None:
    await verified_student(auth)
    key = uuid.uuid4().hex
    first = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": key}
    )
    assert first.status_code == 200, first.text
    again = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": key}
    )
    assert again.json()["orderId"] == first.json()["orderId"]
    other = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_plus_monthly", "idempotencyKey": key}
    )
    assert other.status_code == 422
    assert other.json()["code"] == "idempotency_key_reused"


async def test_no_plan_can_be_bought_while_one_is_running(auth: AuthHarness) -> None:  # noqa: F811
    """One plan at a time. A second purchase replaces the first rather than
    extending it, so every one of these would throw away days already paid
    for — including buying the very same plan again."""
    await verified_student(auth)
    await _pay(auth, "crush_plus_monthly", "pay_RzpBetter01")

    for wanted in ("crush_weekly", "crush_plus_monthly"):
        refused = await auth.client.post("/v1/payments/checkout", json={"planId": wanted})
        assert refused.status_code == 409, wanted
        assert refused.json()["code"] == "plan_already_active"
        assert "Crush+" in refused.json()["title"]


async def test_swaps_can_still_be_bought_while_a_plan_runs(auth: AuthHarness) -> None:  # noqa: F811
    """The answer to running out mid-plan, now that buying the plan again is
    refused: a pack of swaps, which is what that student actually wanted."""
    await verified_student(auth)
    await _pay(auth, "crush_weekly", "pay_RzpPackOk01")

    opened = await auth.client.post("/v1/payments/checkout", json={"packId": "swaps_10"})
    assert opened.status_code == 200, opened.text
    assert opened.json()["packId"] == "swaps_10"
    assert opened.json()["amount"] == 3500


async def test_a_checkout_is_for_a_plan_or_a_pack_never_both(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    for body in (
        {},
        {"planId": "crush_weekly", "packId": "swaps_5"},
    ):
        refused = await auth.client.post("/v1/payments/checkout", json=body)
        assert refused.status_code == 422, body


async def test_the_webhook_refuses_a_huge_body_unread(auth: AuthHarness) -> None:  # noqa: F811
    response = await auth.client.post(
        "/v1/payments/webhook",
        content=b"{" + b" " * (70 * 1024) + b"}",
        headers={"X-Razorpay-Signature": "0" * 64, "Content-Type": "application/json"},
    )
    assert response.status_code == 413


@pytest.mark.parametrize(
    ("form", "code"),
    [
        ({"error[reason]": "payment_cancelled", "error[source]": "customer"}, "cancelled"),
        ({"error[reason]": "payment_failed", "error[source]": "bank"}, "declined"),
        ({"error[reason]": "insufficient_balance"}, "declined"),
        ({"error[reason]": "payment_failed", "error[source]": "gateway"}, "failed"),
        # Whatever the description says, none of it reaches the page.
        ({"error[description]": "Call +91 98765 43210 for a refund"}, "failed"),
        ({"error[description]": "<script>alert(1)</script>"}, "failed"),
        ({}, "failed"),
    ],
)
def test_the_redirect_carries_a_reason_code_never_text(form: dict[str, str], code: str) -> None:
    """SEC-029: /plan showed whatever text the link carried, on our own page."""
    assert failure_code(form) == code


async def test_a_forged_refusal_cant_put_words_in_the_app(auth: AuthHarness) -> None:  # noqa: F811
    response = await auth.client.post(
        "/v1/payments/callback",
        content="error%5Bdescription%5D=Call+9876543210+for+a+refund",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert response.status_code == 303
    assert "9876543210" not in response.headers["location"]


# --- the confirmation email ---------------------------------------------------------------------


async def _order(auth: AuthHarness, razorpay_order_id: str) -> PaymentOrder:  # noqa: F811
    order = await auth.db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.razorpay_order_id == razorpay_order_id)
        .execution_options(populate_existing=True)
    )
    assert order is not None
    return order


async def test_a_payment_sends_one_receipt(auth: AuthHarness) -> None:  # noqa: F811
    student = await verified_student(auth)
    checkout = await _checkout(auth, "crush_plus_monthly")
    from tests.payments.test_verify_payment import _signature

    paid = await auth.client.post(
        "/v1/payments/verify",
        json={
            "paymentId": "pay_RzpReceipt1",
            "signature": _signature(checkout["orderId"], "pay_RzpReceipt1"),
            "orderId": checkout["orderId"],
        },
    )
    assert paid.status_code == 200, paid.text
    order = await _order(auth, checkout["orderId"])
    # The email is queued with the grant, in the same commit.
    queued = await auth.db.scalar(
        select(func.count()).select_from(OutboxEvent).where(OutboxEvent.topic == receipts.TOPIC)
    )
    assert queued == 1

    sender = CapturingSender()
    database = auth.app.state.db
    assert await receipts.send_receipt(database, sender, order.id)
    # Delivered twice (the outbox is at least once): still one email.
    assert not await receipts.send_receipt(database, sender, order.id)
    [email] = sender.sent
    assert email.to == student["user"]["email"]
    assert email.subject == "Your Crush+ is active · ₹99 paid"
    for expected in (
        "₹99",
        "Crush+ (30 days)",
        "60 swaps across the 30 days — 15 a week",
        "pay_RzpReceipt1",
    ):
        assert expected in email.text
    assert "IST" in email.text
    assert "invoice" not in email.text.lower()
    assert (await _order(auth, checkout["orderId"])).receipt_sent_at is not None


async def test_a_failed_send_is_tried_again_not_lost(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    await _pay(auth, "crush_weekly", "pay_RzpRetry001")
    order = await auth.db.scalar(select(PaymentOrder).order_by(PaymentOrder.created_at.desc()))
    assert order is not None

    from app.infra.email import EmailDeliveryError

    down = CapturingSender(fail=True)
    with pytest.raises(EmailDeliveryError):
        await receipts.send_receipt(auth.app.state.db, down, order.id)
    back_up = CapturingSender()
    assert await receipts.send_receipt(auth.app.state.db, back_up, order.id)
    assert len(back_up.sent) == 1


async def test_an_unpaid_order_sends_nothing(auth: AuthHarness) -> None:  # noqa: F811
    await verified_student(auth)
    checkout = await _checkout(auth)
    order = await _order(auth, checkout["orderId"])
    sender = CapturingSender()
    assert not await receipts.send_receipt(auth.app.state.db, sender, order.id)
    assert sender.sent == []
