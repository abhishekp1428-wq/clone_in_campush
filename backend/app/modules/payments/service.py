"""Payments service: Checkout, signature verification, webhooks, and
entitlement management (Phase 19).

Enforces:
- Constant-time signature verification.
- Entitlement grant ONLY on verified payment.
- Idempotent deduplication by event id.
- Cancellation takes effect at period end (D10).
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import bad_request, not_found, service_unavailable, unprocessable
from app.core.logging import get_logger
from app.db.enums import EntitlementSource, PaymentProvider, PaymentStatus, PlanPeriod
from app.db.models.billing import Entitlement, Plan
from app.db.models.payments import PaymentOrder, PaymentWebhookEvent
from app.modules.payments.razorpay import (
    RazorpayError,
    RazorpayGateway,
    create_gateway_order_id,
    create_gateway_subscription_id,
    verify_order_signature,
    verify_webhook_signature,
)
from app.modules.payments.schemas import (
    CancelSubscriptionOut,
    CheckoutIn,
    CheckoutOut,
    SubscriptionOut,
    VerifyPaymentIn,
    VerifyPaymentOut,
)

log = get_logger(__name__)

# The column's width: `payment_webhook_events.event_id`.
_MAX_EVENT_ID = 100


def _period_duration(period: PlanPeriod) -> timedelta:
    if period == PlanPeriod.WEEK:
        return timedelta(days=7)
    return timedelta(days=30)


def _entity(payload: dict[str, Any], kind: str) -> dict[str, Any]:
    """The payment or subscription inside a webhook, or nothing."""
    container = payload.get("payload")
    held = container.get(kind) if isinstance(container, dict) else None
    entity = held.get("entity") if isinstance(held, dict) else None
    return entity if isinstance(entity, dict) else {}


def _audit_record(
    event_type: str, payment: dict[str, Any], subscription: dict[str, Any]
) -> dict[str, Any]:
    """What a webhook leaves behind: enough to trace a payment, and no more.

    The event itself carries the student's phone, email, UPI id and card digits.
    Razorpay keeps those; nothing here reads them, so they aren't copied.
    """
    return {
        "event": event_type,
        "order_id": payment.get("order_id"),
        "payment_id": payment.get("id"),
        "subscription_id": subscription.get("id"),
        "amount": payment.get("amount"),
        "currency": payment.get("currency"),
        "status": payment.get("status"),
    }


def _already_granted(order: PaymentOrder, payment_id: str) -> datetime | None:
    """When `order` is already paid by this payment, how long its plan runs.

    The same payment reported twice — by the browser and the webhook, or a retry
    after a dropped response — is one plan, not two.
    """
    if order.status != PaymentStatus.ACTIVE:
        return None
    if order.razorpay_payment_id != payment_id:
        raise bad_request(
            "payment_already_used",
            "This order has already been verified with another payment.",
        )
    if order.current_period_end is None:
        raise bad_request("invalid_payment_order", "The payment order is incomplete.")
    return order.current_period_end


async def _grant(
    db: AsyncSession, order: PaymentOrder, plan: Plan, payment_id: str, now: datetime, note: str
) -> datetime:
    """Marks `order` paid by `payment_id` and gives its student the plan.

    The one place a payment becomes a plan. The browser's confirmation and
    Razorpay's webhook race each other, and whichever arrives second has to
    recognise the same payment — so both record its id here, and both replace
    whatever plan the student held rather than stacking a second one on it.
    """
    valid_until = now + _period_duration(plan.period)
    order.razorpay_payment_id = payment_id
    order.status = PaymentStatus.ACTIVE
    order.current_period_start = now
    order.current_period_end = valid_until
    await db.execute(
        update(Entitlement)
        .where(
            Entitlement.user_id == order.user_id,
            Entitlement.revoked_at.is_(None),
            Entitlement.valid_until > now,
        )
        .values(revoked_at=now)
    )
    db.add(
        Entitlement(
            user_id=order.user_id,
            plan_id=plan.id,
            source=EntitlementSource.SUBSCRIPTION,
            valid_from=now,
            valid_until=valid_until,
            note=note,
        )
    )
    return valid_until


async def create_checkout(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: CheckoutIn,
    settings: Settings,
    gateway: RazorpayGateway,
) -> CheckoutOut:
    """Creates a Razorpay checkout session (order or subscription)."""
    # The plan row carries the price the student is about to be charged. A
    # hardcoded catalogue standing in for it would quote a price the database
    # never agreed to, and the verified payment would then be reconciled
    # against a different amount.
    plan = await db.get(Plan, body.plan_id)
    if plan is None or not plan.is_active or plan.price_paise <= 0:
        raise unprocessable("invalid_plan", "That plan is not available for purchase.")

    # Idempotent retry: the same key must return the same order, never a second
    # one, so a failure to look it up cannot be shrugged off.
    if body.idempotency_key:
        existing = await db.scalar(
            select(PaymentOrder).where(
                PaymentOrder.user_id == user_id,
                PaymentOrder.idempotency_key == body.idempotency_key,
            )
        )
        if existing is not None:
            return CheckoutOut(
                key_id=settings.razorpay_key_id,
                simulated=settings.razorpay_simulate_local,
                order_id=existing.razorpay_order_id,
                subscription_id=existing.razorpay_subscription_id,
                amount=existing.amount_paise,
                currency=existing.currency,
                plan_id=plan.id,
                name=plan.name,
            )

    # Weekly uses 7-day order or subscription per D10; monthly uses subscription
    is_subscription = plan.period == PlanPeriod.MONTH

    if settings.razorpay_simulate_local:
        # Local development has no Razorpay account. The ids are generated here
        # and `verify_payment` skips the signature in this environment only;
        # everywhere else the order is created at Razorpay first.
        order_id = None if is_subscription else create_gateway_order_id()
        subscription_id = create_gateway_subscription_id() if is_subscription else None
    elif is_subscription:
        # A recurring plan is a Razorpay *subscription*, created against a plan
        # that has to exist in their dashboard first (MW-044). That call is not
        # written yet, and a locally invented subscription id would open
        # Checkout against something Razorpay has never heard of: the student
        # would be charged for a subscription nobody can bill or cancel.
        # Refusing is the only honest answer until MW-044 is done.
        raise unprocessable(
            "plan_not_purchasable",
            "This plan can't be bought yet. Crush is available now.",
        )
    else:
        # The order must exist at Razorpay before Checkout opens: a payment with
        # an id Razorpay never issued cannot be captured, and is refunded.
        try:
            created = await gateway.create_order(
                amount_paise=plan.price_paise,
                currency=plan.currency,
                receipt=f"cc-{uuid.uuid4().hex[:18]}",
                notes={"plan_id": plan.id},
            )
        except RazorpayError as exc:
            raise service_unavailable(
                "payment_provider_unavailable", "Payments are unavailable right now."
            ) from exc
        order_id = created.id
        subscription_id = None

    # The order row is what the signature is later verified against: handing the
    # client a checkout we never recorded makes the payment unverifiable.
    order = PaymentOrder(
        user_id=user_id,
        plan_id=plan.id,
        provider=PaymentProvider.RAZORPAY,
        status=PaymentStatus.CREATED,
        amount_paise=plan.price_paise,
        currency=plan.currency,
        razorpay_order_id=order_id,
        razorpay_subscription_id=subscription_id,
        idempotency_key=body.idempotency_key,
    )
    db.add(order)
    await db.commit()
    await db.refresh(order)

    return CheckoutOut(
        key_id=settings.razorpay_key_id,
        simulated=settings.razorpay_simulate_local,
        order_id=order_id,
        subscription_id=subscription_id,
        amount=plan.price_paise,
        currency=plan.currency,
        plan_id=plan.id,
        name=plan.name,
    )


async def verify_payment(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: VerifyPaymentIn,
    settings: Settings,
    gateway: RazorpayGateway,
) -> VerifyPaymentOut:
    """The browser's confirmation, after Checkout's sheet reports a payment."""
    if not body.order_id:
        raise bad_request(
            "missing_identifier",
            "A recorded Razorpay order_id is required for payment verification.",
        )

    order = await db.scalar(
        select(PaymentOrder).where(
            PaymentOrder.razorpay_order_id == body.order_id,
            PaymentOrder.user_id == user_id,
        )
    )
    if order is None:
        raise not_found("payment_order_not_found", "Payment order was not found.")

    # Recurring subscriptions need their own provider-side lifecycle. Do not
    # treat a subscription signature as proof that an order was captured.
    if body.subscription_id and order.status != PaymentStatus.ACTIVE:
        raise unprocessable(
            "subscription_verification_unavailable",
            "Subscription verification is not available yet.",
        )

    valid_until = await confirm_payment(
        db, order, body.payment_id, body.signature, settings, gateway
    )
    return VerifyPaymentOut(
        success=True,
        plan_id=order.plan_id,
        status="active",
        valid_until=valid_until,
    )


async def order_for_callback(db: AsyncSession, order_id: str) -> PaymentOrder | None:
    """The order a Checkout redirect reports on, found by Razorpay's id alone.

    The redirect arrives as a cross-site POST from Razorpay, which a
    SameSite=Lax session cookie does not travel with, so there is no student to
    match it against. It doesn't need one: only Razorpay can sign for the order,
    and the plan goes to whoever the order belongs to.
    """
    order: PaymentOrder | None = await db.scalar(
        select(PaymentOrder).where(PaymentOrder.razorpay_order_id == order_id)
    )
    return order


async def confirm_payment(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    signature: str,
    settings: Settings,
    gateway: RazorpayGateway,
) -> datetime:
    """Proves Razorpay captured `payment_id` for `order`, then grants its plan.

    The single check behind both ways a payment comes back: Checkout's sheet
    calling /verify in a browser, and Razorpay's redirect to /callback inside
    the app. Returns when the plan now runs until.
    """
    # Whether a plan can be paid for is the plan's own business (a paid, active
    # row), not a list here that a new tier has to be remembered into.
    ordered_plan = await db.get(Plan, order.plan_id)
    if ordered_plan is None or ordered_plan.price_paise <= 0:
        raise unprocessable("invalid_plan", "The payment order has an unsupported plan.")

    granted_until = _already_granted(order, payment_id)
    if granted_until is not None:
        return granted_until

    if not settings.razorpay_simulate_local:
        key_secret = settings.razorpay_key_secret.get_secret_value()
        order_id = order.razorpay_order_id or ""
        if not verify_order_signature(order_id, payment_id, signature, key_secret):
            raise bad_request("invalid_signature", "Payment signature verification failed.")

        try:
            payment = await gateway.fetch_payment(payment_id)
        except RazorpayError as exc:
            raise service_unavailable(
                "payment_provider_unavailable",
                "Payment status could not be confirmed. Please try again.",
            ) from exc

        if payment.id != payment_id:
            raise bad_request("payment_mismatch", "The payment ID does not match.")
        if payment.order_id != order.razorpay_order_id:
            raise bad_request("payment_mismatch", "The payment does not match this order.")
        if payment.status != "captured":
            raise bad_request(
                "payment_not_captured",
                "The payment has not been captured successfully.",
            )
        if payment.amount_paise != order.amount_paise or payment.currency != order.currency:
            raise bad_request(
                "payment_mismatch",
                "The payment amount or currency does not match the order.",
            )

    # Asking Razorpay took a network round trip, and the webhook reports the same
    # moment. Whoever holds this row first grants; the other finds it done. Without
    # it each sees the order unpaid, and the student ends up holding two plans.
    await db.refresh(order, with_for_update=True)
    granted_until = _already_granted(order, payment_id)
    if granted_until is not None:
        await db.commit()
        return granted_until

    now = datetime.now(UTC)
    plan = await db.get(Plan, order.plan_id)
    if plan is None or not plan.is_active:
        raise unprocessable("invalid_plan", "The purchased plan is no longer available.")

    try:
        valid_until = await _grant(
            db, order, plan, payment_id, now, note=f"Razorpay payment {payment_id}"
        )
        await db.commit()
    except Exception as exc:
        log.error("grant_entitlement_failed", error=str(exc))
        await db.rollback()
        raise
    return valid_until


async def handle_webhook(
    db: AsyncSession,
    raw_body: bytes,
    signature_header: str | None,
    event_id_header: str | None,
    payload: dict[str, Any],
    settings: Settings,
) -> dict[str, str]:
    """Processes inbound Razorpay webhooks idempotently.

    Delivery is at least once and in no promised order. Anything but a 2xx is a
    failure to Razorpay, which retries for 24 hours and then turns the webhook
    off, so a genuine event is never refused for its contents.
    """
    if not signature_header:
        raise bad_request("missing_signature", "Missing X-Razorpay-Signature header.")

    webhook_secret = settings.razorpay_webhook_secret.get_secret_value()
    if not verify_webhook_signature(raw_body, signature_header, webhook_secret):
        raise bad_request("invalid_signature", "Invalid webhook signature.")

    # Razorpay sends the event's id in a header; the body has none. The signature
    # already proved the event genuine, so without the header the event's own
    # bytes stand in for the id.
    event_id = (event_id_header or "").strip()
    if not event_id or len(event_id) > _MAX_EVENT_ID:
        event_id = hashlib.sha256(raw_body).hexdigest()

    event_type = str(payload.get("event") or "unknown")
    entity = _entity(payload, "payment")
    sub_entity = _entity(payload, "subscription")
    sub_id = sub_entity.get("id")
    order_id = entity.get("order_id")
    payment_id = entity.get("id")

    # Claiming the event is one statement, so two copies landing together can't
    # both pass a check and then collide: the second waits, and finds it taken.
    claimed = await db.scalar(
        insert(PaymentWebhookEvent)
        .values(
            event_id=event_id,
            event_type=event_type,
            payload=_audit_record(event_type, entity, sub_entity),
            processed_at=datetime.now(UTC),
        )
        .on_conflict_do_nothing(index_elements=[PaymentWebhookEvent.event_id])
        .returning(PaymentWebhookEvent.id)
    )
    if claimed is None:
        return {"status": "already_processed"}

    if event_type in ("payment.captured", "order.paid") and order_id and payment_id:
        # The safety net for a student whose app closed between paying and
        # confirming: Razorpay tells the server directly, and the plan is theirs.
        order = await db.scalar(
            select(PaymentOrder).where(PaymentOrder.razorpay_order_id == order_id).with_for_update()
        )
        if order and order.status != PaymentStatus.ACTIVE:
            plan = await db.get(Plan, order.plan_id)
            paid_in_full = (
                entity.get("amount") == order.amount_paise
                and entity.get("currency") == order.currency
            )
            if not paid_in_full:
                # The same refusal the student's confirmation makes. Answered with
                # a 200 all the same: a retry can't change what was paid.
                log.error("payment_webhook_amount_mismatch", event_id=event_id)
            elif plan:
                await _grant(
                    db,
                    order,
                    plan,
                    str(payment_id),
                    datetime.now(UTC),
                    note=f"Razorpay payment {payment_id} (webhook {event_id})",
                )

    elif event_type in ("subscription.cancelled", "subscription.halted") and sub_id:
        sub_order = await db.scalar(
            select(PaymentOrder).where(PaymentOrder.razorpay_subscription_id == sub_id)
        )
        if sub_order:
            sub_order.status = (
                PaymentStatus.CANCELLED
                if event_type == "subscription.cancelled"
                else PaymentStatus.HALTED
            )

    await db.commit()
    return {"status": "ok"}


async def get_subscription(db: AsyncSession, user_id: uuid.UUID) -> SubscriptionOut:
    """Returns current active plan and subscription status."""
    now = datetime.now(UTC)
    entitlement = await db.scalar(
        select(Entitlement)
        .where(
            Entitlement.user_id == user_id,
            Entitlement.valid_from <= now,
            Entitlement.valid_until > now,
            Entitlement.revoked_at.is_(None),
        )
        .order_by(Entitlement.valid_until.desc())
    )

    if entitlement is None:
        return SubscriptionOut(active=False)

    plan = await db.get(Plan, entitlement.plan_id)
    order = await db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.user_id == user_id, PaymentOrder.status == PaymentStatus.ACTIVE)
        .order_by(PaymentOrder.created_at.desc())
    )

    return SubscriptionOut(
        active=True,
        plan_id=entitlement.plan_id,
        plan_name=plan.name if plan else None,
        status="active",
        valid_until=entitlement.valid_until,
        cancel_at_period_end=order.cancel_at_period_end if order else False,
    )


async def cancel_subscription(db: AsyncSession, user_id: uuid.UUID) -> CancelSubscriptionOut:
    """Cancels a subscription; access remains until current period ends (D10)."""
    now = datetime.now(UTC)
    order = await db.scalar(
        select(PaymentOrder)
        .where(
            PaymentOrder.user_id == user_id,
            PaymentOrder.status == PaymentStatus.ACTIVE,
        )
        .order_by(PaymentOrder.created_at.desc())
    )
    if order is None:
        raise not_found("no_active_subscription", "No active subscription found.")

    order.cancel_at_period_end = True
    effective_at = order.current_period_end or now

    record_audit(
        db,
        "billing.subscription_cancelled",
        actor_user_id=user_id,
        target_type="payment_order",
        target_id=order.id,
        details={"effective_at": effective_at.isoformat()},
    )

    await db.commit()
    return CancelSubscriptionOut(cancelled=True, effective_at=effective_at)
