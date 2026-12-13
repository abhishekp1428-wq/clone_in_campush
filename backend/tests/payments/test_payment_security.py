"""What can't be bought around, and the one confirmation email per payment.

- On a deployed server's test keys only the listed testers can check out
  (Razorpay's test cards are public: anyone else would get a plan for nothing).
- Checkout is rate limited per student; the payment page per network.
- An idempotency key can't be replayed for a different plan.
- A lower plan can't cut a better one short.
- The webhook reads nothing large before checking the signature.
- The payment page can't put made-up words into the app, and Razorpay's own
  failure text never reaches it either.
- A confirmed payment sends one receipt, however often the event is delivered.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import DBAPIError

from app.core.config import AppEnv, Settings
from app.db.models import OutboxEvent
from app.db.models.payments import PaymentOrder
from app.infra.outbox import STALE_AFTER
from app.modules.payments import receipts
from app.modules.payments.service import failure_code
from tests.auth.conftest import AuthHarness, CapturingSender
from tests.payments.support import checkout, confirm, gateway, page, pay
from tests.profiles.conftest import verified_student

pytestmark = pytest.mark.integration


def _buy(plan: str | None = "crush_weekly", pack: str | None = None) -> dict[str, str]:
    """A checkout body, one tap's own key."""
    item = ("packId", pack) if pack else ("planId", plan or "")
    return {item[0]: item[1], "idempotencyKey": uuid.uuid4().hex}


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
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A payment gateway's reviewer is here to watch a payment happen. Told
    "payments open soon", they would report the integration as broken."""
    from app.modules.auth import reviewer
    from tests.conftest import TEST_AUTH_SECRET

    monkeypatch.setattr(Settings, "checkout_open_to", lambda self, email: False)
    await verified_student(auth)
    email = (await auth.client.get("/v1/me")).json()["email"]
    refused = await auth.client.post("/v1/payments/checkout", json=_buy())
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
    opened = await auth.client.post("/v1/payments/checkout", json=_buy())
    assert opened.status_code == 200, opened.text
    assert opened.json()["payUrl"]


async def test_a_revoked_reviewer_cannot_pay_either(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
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
    refused = await auth.client.post("/v1/payments/checkout", json=_buy())
    assert refused.status_code == 409
    assert refused.json()["code"] == "payments_not_open"


async def test_a_student_not_on_the_list_is_told_payments_arent_open(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(Settings, "checkout_open_to", lambda self, email: False)
    await verified_student(auth)
    refused = await auth.client.post("/v1/payments/checkout", json=_buy())
    assert refused.status_code == 409
    assert refused.json()["code"] == "payments_not_open"
    assert gateway(auth).created == []  # nothing was opened at Razorpay


# --- abuse --------------------------------------------------------------------------------------


async def test_checkout_is_rate_limited(auth: AuthHarness) -> None:
    await verified_student(auth)
    for _ in range(20):
        response = await auth.client.post("/v1/payments/checkout", json=_buy())
        assert response.status_code == 200, response.text
    limited = await auth.client.post("/v1/payments/checkout", json=_buy())
    assert limited.status_code == 429


async def test_the_payment_page_is_rate_limited(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    for _ in range(30):
        response = await confirm(auth, made, "pay_x", "0" * 64)
        assert response.status_code == 400
    assert (await confirm(auth, made, "pay_x", "0" * 64)).status_code == 429


async def test_a_checkout_key_cant_be_replayed_for_another_plan(auth: AuthHarness) -> None:
    await verified_student(auth)
    key = uuid.uuid4().hex
    first = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_weekly", "idempotencyKey": key}
    )
    assert first.status_code == 200, first.text
    other = await auth.client.post(
        "/v1/payments/checkout", json={"planId": "crush_plus_monthly", "idempotencyKey": key}
    )
    assert other.status_code == 422
    assert other.json()["code"] == "idempotency_key_reused"


async def test_a_checkout_without_its_own_key_is_refused(auth: AuthHarness) -> None:
    """Without a key a retried tap would make a second order."""
    await verified_student(auth)
    refused = await auth.client.post("/v1/payments/checkout", json={"planId": "crush_weekly"})
    assert refused.status_code == 422


async def test_no_plan_can_be_bought_while_one_is_running(auth: AuthHarness) -> None:
    """One plan at a time: a second purchase would throw away days already paid for."""
    await verified_student(auth)
    await pay(auth, "crush_plus_monthly", "pay_RzpBetter01")
    for wanted in ("crush_weekly", "crush_plus_monthly"):
        refused = await auth.client.post("/v1/payments/checkout", json=_buy(wanted))
        assert refused.status_code == 409, wanted
        assert refused.json()["code"] == "plan_already_active"
        assert "Crush+" in refused.json()["title"]


async def test_swaps_can_still_be_bought_while_a_plan_runs(auth: AuthHarness) -> None:
    await verified_student(auth)
    await pay(auth, "crush_weekly", "pay_RzpPackOk01")
    opened = await auth.client.post("/v1/payments/checkout", json=_buy(pack="swaps_10"))
    assert opened.status_code == 200, opened.text
    assert (opened.json()["packId"], opened.json()["amount"]) == ("swaps_10", 3500)


async def test_a_checkout_is_for_a_plan_or_a_pack_never_both(auth: AuthHarness) -> None:
    await verified_student(auth)
    key = {"idempotencyKey": uuid.uuid4().hex}
    for body in ({**key}, {"planId": "crush_weekly", "packId": "swaps_5", **key}):
        refused = await auth.client.post("/v1/payments/checkout", json=body)
        assert refused.status_code == 422, body


async def test_the_webhook_refuses_a_huge_body_unread(auth: AuthHarness) -> None:
    response = await auth.client.post(
        "/v1/payments/webhook",
        content=b"{" + b" " * (70 * 1024) + b"}",
        headers={"X-Razorpay-Signature": "0" * 64, "Content-Type": "application/json"},
    )
    assert response.status_code == 413


@pytest.mark.parametrize(
    ("reason", "source", "code"),
    [
        ("payment_cancelled", "customer", "cancelled"),
        ("payment_failed", "bank", "declined"),
        ("insufficient_balance", "", "declined"),
        ("payment_timed_out", "", "timed_out"),
        ("payment_failed", "gateway", "failed"),
        # Whatever Razorpay's description says, none of it is read.
        ("", "", "failed"),
    ],
)
def test_a_failure_is_a_code_never_razorpays_text(reason: str, source: str, code: str) -> None:
    """SEC-029: a page once showed whatever text a link carried, on our own site."""
    assert failure_code(reason, source) == code


async def test_the_page_link_cant_be_used_for_someone_elses_order(auth: AuthHarness) -> None:
    """A payment signed for one order can't be confirmed through another's link."""
    await verified_student(auth)
    mine = await checkout(auth, None, pack_id="swaps_5")
    other = await checkout(auth, None, pack_id="swaps_10")
    from tests.payments.support import signature

    crossed = await page(
        auth,
        "confirm",
        token=mine["token"],
        paymentId="pay_Crossed0001",
        signature=signature(other["razorpayOrderId"], "pay_Crossed0001"),
    )
    assert crossed.status_code == 400


# --- the confirmation email ---------------------------------------------------------------------


async def _order(auth: AuthHarness, order_id: str) -> PaymentOrder:
    order = await auth.db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.id == uuid.UUID(order_id))
        .execution_options(populate_existing=True)
    )
    assert order is not None
    return order


async def test_a_payment_sends_one_receipt(auth: AuthHarness) -> None:
    student = await verified_student(auth)
    paid = await pay(auth, "crush_plus_monthly", "pay_RzpReceipt1")
    order = await _order(auth, paid["orderId"])
    queued = await auth.db.scalar(
        select(func.count()).select_from(OutboxEvent).where(OutboxEvent.topic == receipts.TOPIC)
    )
    assert queued == 1

    sender = CapturingSender()
    database = auth.app.state.db
    assert await receipts.send_receipt(database, sender, order.id)
    # Delivered twice (the outbox is at least once): still one email.
    assert not await receipts.send_receipt(database, sender, order.id)
    # Unless the student asks for it again.
    assert await receipts.send_receipt(database, sender, order.id, again=True)
    first, _ = sender.sent
    assert first.to == student["user"]["email"]
    assert first.subject == "Your Crush+ is active · ₹99 paid"
    for expected in (
        "₹99",
        "Crush+ (30 days)",
        "60 swaps across the 30 days — 15 a week",
        "pay_RzpReceipt1",
    ):
        assert expected in first.text
    assert "IST" in first.text
    assert (await _order(auth, paid["orderId"])).receipt_sent_at is not None


async def test_a_failed_send_is_tried_again_not_lost(auth: AuthHarness) -> None:
    await verified_student(auth)
    paid = await pay(auth, "crush_weekly", "pay_RzpRetry001")
    from app.infra.email import EmailDeliveryError

    down = CapturingSender(fail=True)
    with pytest.raises(EmailDeliveryError):
        await receipts.send_receipt(auth.app.state.db, down, uuid.UUID(paid["orderId"]))
    back_up = CapturingSender()
    assert await receipts.send_receipt(auth.app.state.db, back_up, uuid.UUID(paid["orderId"]))
    assert len(back_up.sent) == 1


async def test_an_unpaid_order_sends_nothing(auth: AuthHarness) -> None:
    await verified_student(auth)
    made = await checkout(auth)
    sender = CapturingSender()
    assert not await receipts.send_receipt(auth.app.state.db, sender, uuid.UUID(made["orderId"]))


# --- the email service is never asked while the order is held ------------------------------------


class _WatchingSender(CapturingSender):
    """Notes whether the order could be locked by someone else while it was sending."""

    def __init__(self, auth: AuthHarness, order_id: uuid.UUID, pause: float = 0.0) -> None:
        super().__init__()
        self.auth = auth
        self.order_id = order_id
        self.pause = pause
        self.free_to_lock: bool | None = None

    async def send(self, message: Any) -> None:
        async with self.auth.app.state.db.session() as other:
            try:
                await other.execute(
                    select(PaymentOrder.id)
                    .where(PaymentOrder.id == self.order_id)
                    .with_for_update(nowait=True)
                )
                self.free_to_lock = True
            except DBAPIError:
                self.free_to_lock = False
        if self.pause:
            await asyncio.sleep(self.pause)
        await super().send(message)


async def test_the_order_is_not_locked_while_the_email_service_answers(auth: AuthHarness) -> None:
    # The database ends a transaction left open for 30 s. An email service that takes
    # that long to answer must not leave a receipt sent and unrecorded (it would go
    # out again), so no transaction is open while it does.
    await verified_student(auth)
    paid = await pay(auth, "crush_weekly", "pay_RzpNoLock01")
    order_id = uuid.UUID(paid["orderId"])
    sender = _WatchingSender(auth, order_id)
    assert await receipts.send_receipt(auth.app.state.db, sender, order_id)
    assert sender.free_to_lock is True
    assert (await _order(auth, paid["orderId"])).receipt_sent_at is not None


async def test_a_send_that_outlasts_the_outbox_lease_is_not_marked_sent(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Another dispatcher takes an event over after STALE_AFTER, so a send is given up
    # on sooner than that; the event is then retried, and nothing is recorded as sent.
    await verified_student(auth)
    paid = await pay(auth, "crush_weekly", "pay_RzpSlowSend1")
    order_id = uuid.UUID(paid["orderId"])
    assert STALE_AFTER.total_seconds() > receipts.SEND_WITHIN_SECONDS
    monkeypatch.setattr(receipts, "SEND_WITHIN_SECONDS", 0.05)
    with pytest.raises(TimeoutError):
        await receipts.send_receipt(
            auth.app.state.db, _WatchingSender(auth, order_id, pause=1.0), order_id
        )
    assert (await _order(auth, paid["orderId"])).receipt_sent_at is None
    assert await receipts.send_receipt(auth.app.state.db, CapturingSender(), order_id)
