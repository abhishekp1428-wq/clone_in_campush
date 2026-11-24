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
from datetime import UTC, datetime, timedelta, timezone
from typing import Any, Protocol

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import (
    AppError,
    bad_request,
    conflict,
    not_found,
    service_unavailable,
    unprocessable,
)
from app.core.logging import get_logger
from app.db.enums import (
    EntitlementSource,
    PaymentProvider,
    PaymentStatus,
    PlanPeriod,
    SwapBonusReason,
)
from app.db.models.billing import Entitlement, Plan
from app.db.models.identity import User
from app.db.models.likes import QuotaPeriod
from app.db.models.payments import PaymentOrder, PaymentWebhookEvent, SwapPack
from app.infra.outbox import emit
from app.modules.auth.reviewer import active_reviewer
from app.modules.engagement import invites
from app.modules.likes import bonuses
from app.modules.payments.razorpay import (
    GatewayPayment,
    RazorpayError,
    RazorpayGateway,
    create_gateway_order_id,
    verify_order_signature,
    verify_webhook_signature,
)
from app.modules.payments.schemas import (
    CancelSubscriptionOut,
    CheckoutIn,
    CheckoutOut,
    SubscriptionOut,
    SwapPackOut,
    VerifyPaymentIn,
    VerifyPaymentOut,
)

log = get_logger(__name__)

# The column's width: `payment_webhook_events.event_id`.
_MAX_EVENT_ID = 100
_INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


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
    if order.user_id is None:
        # The account was deleted after ordering: there's nobody to give it to.
        # The payment record stays, and an operator refunds it from Razorpay.
        log.error("payment_for_deleted_account", order_id=str(order.id))
        raise unprocessable("account_deleted", "This account no longer exists.")
    valid_until = now + _period_duration(plan.period)
    order.razorpay_payment_id = payment_id
    order.status = PaymentStatus.ACTIVE
    order.current_period_start = now
    order.current_period_end = valid_until
    # What was paid for starts now, full. A period only closes by itself when the
    # plan changes, so without this, buying the same plan again while its period
    # ran would add days and no swaps until that period ended.
    await db.execute(
        update(QuotaPeriod)
        .where(
            QuotaPeriod.user_id == order.user_id,
            QuotaPeriod.period_start <= now,
            QuotaPeriod.period_end > now,
        )
        .values(period_end=func.greatest(now, QuotaPeriod.period_start + timedelta(microseconds=1)))
    )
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
    # A student who joined with a friend's code: their first purchase pays both.
    await invites.reward_first_purchase(db, order.user_id, plan.id)
    # The confirmation email goes out after this commits, never inside it.
    emit(db, "payment.confirmed", {"orderId": str(order.id)})
    return valid_until


async def swap_packs(db: AsyncSession) -> list[SwapPackOut]:
    """The add-on packs on offer, cheapest first."""
    rows = await db.scalars(
        select(SwapPack).where(SwapPack.is_active.is_(True)).order_by(SwapPack.sort_order)
    )
    return [
        SwapPackOut(
            id=pack.id,
            name=pack.name,
            swaps=pack.swaps,
            price_paise=pack.price_paise,
            currency=pack.currency,
        )
        for pack in rows
    ]


async def _grant_pack(
    db: AsyncSession, order: PaymentOrder, pack: SwapPack, payment_id: str, now: datetime
) -> datetime:
    """Marks `order` paid and gives its student the swaps they bought.

    They land in the same ledger as the swaps earned from invites and an
    approved ID card, and like those they never expire. The ledger's key is
    (student, reason, ref) and ref is this order, so the browser's confirmation
    and Razorpay's webhook — which race each other — pay out once between them.
    """
    if order.user_id is None:
        log.error("payment_for_deleted_account", order_id=str(order.id))
        raise unprocessable("account_deleted", "This account no longer exists.")
    order.razorpay_payment_id = payment_id
    order.status = PaymentStatus.ACTIVE
    # Swaps have no period. Both ends are the moment they were bought, which is
    # what makes a repeated report of the same payment recognisable.
    order.current_period_start = now
    order.current_period_end = now
    await bonuses.grant(
        db,
        order.user_id,
        SwapBonusReason.PURCHASED,
        pack.swaps,
        ref=str(order.id),
        at=now,
    )
    record_audit(
        db,
        "payment.swaps_bought",
        actor_user_id=order.user_id,
        target_type="payment_order",
        target_id=order.id,
        details={"pack": pack.id, "swaps": pack.swaps, "payment_id": payment_id},
    )
    # The receipt goes out after this commits, as it does for a plan. It never
    # did for a pack, although the receipt was written for both.
    emit(db, "payment.confirmed", {"orderId": str(order.id)})
    return now


async def _fulfil(
    db: AsyncSession, order: PaymentOrder, payment_id: str, now: datetime, note: str
) -> datetime:
    """Turns a paid order into what it bought: a plan, or a pack of swaps.

    What was on sale when the order was made is what the money paid for. A plan
    or pack withdrawn since is still delivered: refusing it here would leave a
    captured payment with nothing to show for it.
    """
    if order.pack_id is not None:
        pack = await db.get(SwapPack, order.pack_id)
        if pack is None:
            raise unprocessable("invalid_pack", "Those swaps are no longer available.")
        return await _grant_pack(db, order, pack, payment_id, now)
    plan = await db.get(Plan, order.plan_id)
    if plan is None:
        raise unprocessable("invalid_plan", "The purchased plan is no longer available.")
    return await _grant(db, order, plan, payment_id, now, note=note)


async def _settle_captured(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    amount: object,
    currency: object,
    note: str,
) -> bool:
    """Delivers a payment Razorpay reports captured, for an order the caller has
    locked and found unpaid. The webhook's and the reconciler's one way in.

    Never raises for what was paid: nothing a retry could change is a reason
    to refuse Razorpay, which would retry for a day and then switch the
    webhook off. True when something was delivered.
    """
    if amount != order.amount_paise or currency != order.currency:
        # The same refusal the student's confirmation makes.
        log.error("payment_amount_mismatch", order_id=str(order.id))
        return False
    if order.user_id is None:
        # Deleted after ordering: kept, logged, refunded by hand.
        log.error("payment_for_deleted_account", order_id=str(order.id))
        return False
    try:
        await _fulfil(db, order, payment_id, datetime.now(UTC), note=note)
    except AppError as exc:
        log.error("payment_fulfilment_refused", order_id=str(order.id), error_code=exc.code)
        return False
    return True


# --- refunds and disputes -------------------------------------------------------------------------


async def _take_back(db: AsyncSession, order: PaymentOrder, why: str) -> None:
    """A fully refunded, or charged-back, purchase ends: the plan stops now, and
    a pack's swaps come off the balance (as many as are left; spent ones are
    spent). Called with the order locked. Once per order: it is then REFUNDED."""
    now = datetime.now(UTC)
    order.status = PaymentStatus.REFUNDED
    if order.user_id is None:
        return
    taken: dict[str, Any] = {}
    if order.plan_id is not None and order.current_period_start is not None:
        # `_grant` stamps the plan and the order with the same moment, which is
        # what ties an entitlement to the payment that bought it.
        ended = await db.execute(
            update(Entitlement)
            .where(
                Entitlement.user_id == order.user_id,
                Entitlement.plan_id == order.plan_id,
                Entitlement.source == EntitlementSource.SUBSCRIPTION,
                Entitlement.valid_from == order.current_period_start,
                Entitlement.revoked_at.is_(None),
            )
            .values(revoked_at=now)
            .returning(Entitlement.id)
        )
        taken["plan_ended"] = len(ended.all())
    if order.pack_id is not None:
        pack = await db.get(SwapPack, order.pack_id)
        swaps = pack.swaps if pack else 0
        await db.execute(
            update(User)
            .where(User.id == order.user_id)
            .values(bonus_swaps=func.greatest(User.bonus_swaps - swaps, 0))
        )
        taken["swaps"] = swaps
    # An invite pays both sides on the invited student's first plan. A plan
    # that is refunded isn't one, so unless another still stands the thank-you
    # goes too; otherwise buying and refunding would farm it.
    if order.plan_id is not None and not await _a_purchase_stands(db, order.user_id, order.id):
        taken["invite_bonus"] = await invites.take_back_purchase_bonus(db, order.user_id)
    record_audit(
        db,
        "payment.taken_back",
        target_type="payment_order",
        target_id=order.id,
        details={"why": why, **taken},
    )


async def _a_purchase_stands(db: AsyncSession, user_id: uuid.UUID, except_order: uuid.UUID) -> bool:
    found = await db.scalar(
        select(PaymentOrder.id)
        .where(
            PaymentOrder.user_id == user_id,
            PaymentOrder.id != except_order,
            PaymentOrder.plan_id.is_not(None),
            PaymentOrder.status == PaymentStatus.ACTIVE,
        )
        .limit(1)
    )
    return found is not None


def _fully_refunded(order: PaymentOrder, payment: dict[str, Any], refund: dict[str, Any]) -> bool:
    if payment.get("refund_status") == "full":
        return True
    for amount in (payment.get("amount_refunded"), refund.get("amount")):
        if isinstance(amount, int) and amount >= order.amount_paise:
            return True
    return False


async def _order_paid_by(db: AsyncSession, payment_id: object) -> PaymentOrder | None:
    if not isinstance(payment_id, str) or not payment_id:
        return None
    order: PaymentOrder | None = await db.scalar(
        select(PaymentOrder).where(PaymentOrder.razorpay_payment_id == payment_id).with_for_update()
    )
    return order


# --- reconciliation -------------------------------------------------------------------------------

#: Orders still unpaid this long after checkout are asked about at Razorpay. The
#: webhook is the safety net for an app that closed mid-payment; this is the net
#: under the net, for a webhook that never came (misconfigured, switched off).
RECONCILE_AFTER = timedelta(minutes=20)
RECONCILE_WITHIN = timedelta(days=3)
RECONCILE_BATCH = 50


class ListsOrderPayments(Protocol):
    """What the reconciler needs of Razorpay (``RazorpayGateway.order_payments``)."""

    async def order_payments(self, order_id: str) -> list[GatewayPayment]: ...


async def reconcile(db: AsyncSession, gateway: ListsOrderPayments) -> int:
    """Delivers orders whose payment Razorpay captured but nobody confirmed.
    Returns how many were delivered."""
    now = datetime.now(UTC)
    stale = list(
        (
            await db.scalars(
                select(PaymentOrder.id)
                .where(
                    PaymentOrder.status == PaymentStatus.CREATED,
                    PaymentOrder.created_at < now - RECONCILE_AFTER,
                    PaymentOrder.created_at > now - RECONCILE_WITHIN,
                    PaymentOrder.razorpay_order_id.is_not(None),
                )
                .order_by(PaymentOrder.created_at)
                .limit(RECONCILE_BATCH)
            )
        ).all()
    )
    await db.commit()
    delivered = 0
    for order_id in stale:
        order = await db.get(PaymentOrder, order_id)
        if order is None or order.razorpay_order_id is None:
            continue
        razorpay_order_id = order.razorpay_order_id
        # Razorpay is asked with no transaction open, so a slow answer holds
        # no connection or lock (the reason sign-in sends its email after commit).
        await db.rollback()
        try:
            payments = await gateway.order_payments(razorpay_order_id)
        except RazorpayError:
            return delivered  # Razorpay is away: the next run tries again
        captured = next((p for p in payments if p.status == "captured"), None)
        if captured is None:
            continue
        order = await db.get(PaymentOrder, order_id, with_for_update=True, populate_existing=True)
        if order is None:
            continue
        if order.status is PaymentStatus.CREATED and await _settle_captured(
            db,
            order,
            captured.id,
            captured.amount_paise,
            captured.currency,
            note=f"Razorpay payment {captured.id} (reconciled)",
        ):
            delivered += 1
            log.warning("payment_reconciled", order_id=str(order.id))
        await db.commit()
    return delivered


async def _plan_running(
    db: AsyncSession, user_id: uuid.UUID, now: datetime
) -> tuple[Plan, datetime] | None:
    """Any paid plan the student still holds, with when it ends."""
    row = (
        await db.execute(
            select(Plan, Entitlement.valid_until)
            .join(Entitlement, Entitlement.plan_id == Plan.id)
            .where(
                Entitlement.user_id == user_id,
                Entitlement.valid_from <= now,
                Entitlement.valid_until > now,
                Entitlement.revoked_at.is_(None),
            )
            .order_by(Entitlement.valid_until.desc())
            .limit(1)
        )
    ).first()
    return (row[0], row[1]) if row else None


async def create_checkout(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: CheckoutIn,
    settings: Settings,
    gateway: RazorpayGateway,
    email: str = "",
) -> CheckoutOut:
    """Creates a Razorpay order for Checkout."""
    # On a deployed server's test keys, a payment proves nothing: Razorpay's
    # test cards are public. Only the listed testers may go through — and a
    # payment gateway's reviewer, who is here precisely to watch a payment
    # happen and would otherwise be told payments aren't open, which reads as a
    # broken integration. That grant is deliberate, named and time-boxed
    # (auth/reviewer), so it stands in for the list rather than widening it.
    if not settings.checkout_open_to(email) and await active_reviewer(db, email) is None:
        raise conflict("payments_not_open", "Payments open soon. Free stays yours in the meantime.")
    # The row carries the price the student is about to be charged. A hardcoded
    # catalogue standing in for it would quote a price the database never agreed
    # to, and the verified payment would then be reconciled against a different
    # amount.
    if (body.plan_id is None) == (body.pack_id is None):
        raise unprocessable("invalid_purchase", "Choose a plan or a pack of swaps.")

    plan: Plan | None = None
    pack: SwapPack | None = None
    if body.pack_id is not None:
        pack = await db.get(SwapPack, body.pack_id)
        if pack is None or not pack.is_active or pack.price_paise <= 0:
            raise unprocessable("invalid_pack", "Those swaps are not available.")
        product_id, product_name = pack.id, pack.name
        price_paise, currency = pack.price_paise, pack.currency
    else:
        plan = await db.get(Plan, body.plan_id)
        if plan is None or not plan.is_active or plan.price_paise <= 0:
            raise unprocessable("invalid_plan", "That plan is not available for purchase.")
        product_id, product_name = plan.id, plan.name
        price_paise, currency = plan.price_paise, plan.currency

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
            if (existing.plan_id or existing.pack_id) != product_id:
                raise unprocessable(
                    "idempotency_key_reused", "That checkout was started for something else."
                )
            return CheckoutOut(
                key_id=settings.razorpay_key_id,
                simulated=settings.razorpay_simulate_local,
                order_id=existing.razorpay_order_id,
                subscription_id=existing.razorpay_subscription_id,
                amount=existing.amount_paise,
                currency=existing.currency,
                plan_id=existing.plan_id,
                pack_id=existing.pack_id,
                name=product_name,
            )

    # One plan at a time. A second purchase replaces the first rather than
    # extending it, so buying anything while a plan runs throws away the days
    # already paid for — and a student who simply wants more swaps now has a
    # better answer than paying for another week (add-on packs, below).
    running = await _plan_running(db, user_id, datetime.now(UTC)) if plan is not None else None
    if running is not None:
        held, until = running
        raise conflict(
            "plan_already_active",
            f"{held.name} is active until {until.astimezone(_INDIA):%d %b}.",
            "Out of swaps? Add a few to the plan you already have.",
        )

    # Every plan is one payment for one period: 7 days of Crush, 30 of Crush+.
    # Nothing renews by itself, so there is nothing to cancel; a student who
    # wants another period buys it again, and it starts fresh from then.
    # (Recurring billing would be a Razorpay subscription, with renewals, failed
    # charges and cancellation to handle: docs/06-ideas-and-backlog/OPEN_ITEMS.md, item 1.)
    subscription_id = None
    if settings.razorpay_simulate_local:
        # Local development has no Razorpay account. The id is generated here
        # and `verify_payment` skips the signature in this environment only;
        # everywhere else the order is created at Razorpay first.
        order_id = create_gateway_order_id()
    else:
        # The order must exist at Razorpay before Checkout opens: a payment with
        # an id Razorpay never issued cannot be captured, and is refunded.
        try:
            created = await gateway.create_order(
                amount_paise=price_paise,
                currency=currency,
                receipt=f"cc-{uuid.uuid4().hex[:18]}",
                notes={"plan_id": plan.id} if plan else {"pack_id": product_id},
            )
        except RazorpayError as exc:
            raise service_unavailable(
                "payment_provider_unavailable", "Payments are unavailable right now."
            ) from exc
        order_id = created.id

    # The order row is what the signature is later verified against: handing the
    # client a checkout we never recorded makes the payment unverifiable.
    order = PaymentOrder(
        user_id=user_id,
        plan_id=plan.id if plan else None,
        pack_id=pack.id if pack else None,
        provider=PaymentProvider.RAZORPAY,
        status=PaymentStatus.CREATED,
        amount_paise=price_paise,
        currency=currency,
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
        amount=price_paise,
        currency=currency,
        plan_id=plan.id if plan else None,
        pack_id=pack.id if pack else None,
        name=product_name,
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
    # What a pack added, so the app can say "20 swaps added" without asking again.
    pack = await db.get(SwapPack, order.pack_id) if order.pack_id else None
    pack_swaps = pack.swaps if pack else None
    return VerifyPaymentOut(
        success=True,
        plan_id=order.plan_id,
        pack_id=order.pack_id,
        swaps_added=pack_swaps,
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
    # Whether something can be paid for is its own row's business (priced and
    # active), not a list here that every new product has to be remembered into.
    if order.pack_id is not None:
        ordered_pack = await db.get(SwapPack, order.pack_id)
        if ordered_pack is None or ordered_pack.price_paise <= 0:
            raise unprocessable("invalid_pack", "The payment order has unsupported swaps.")
    else:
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
    try:
        valid_until = await _fulfil(
            db, order, payment_id, now, note=f"Razorpay payment {payment_id}"
        )
        await db.commit()
    except Exception as exc:
        # The kind of failure only: a database error's text carries its
        # statement's parameters, which can include the student's address.
        log.error("grant_entitlement_failed", error_type=type(exc).__name__)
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
        # confirming: Razorpay tells the server directly, and what they bought
        # is theirs — a plan or a pack of swaps alike (PAY-008: packs were
        # recorded as handled and never delivered).
        order = await db.scalar(
            select(PaymentOrder).where(PaymentOrder.razorpay_order_id == order_id).with_for_update()
        )
        if order and order.status is PaymentStatus.CREATED:
            await _settle_captured(
                db,
                order,
                str(payment_id),
                entity.get("amount"),
                entity.get("currency"),
                note=f"Razorpay payment {payment_id} (webhook {event_id})",
            )

    elif event_type == "refund.processed":
        # Money returned in full takes back what it bought (PAY-009). A partial
        # refund is a goodwill gesture an operator chose: the purchase stands.
        refund = _entity(payload, "refund")
        order = await _order_paid_by(db, refund.get("payment_id") or payment_id)
        if order and order.status is PaymentStatus.ACTIVE:
            if _fully_refunded(order, entity, refund):
                await _take_back(db, order, "refunded")
            else:
                log.warning("payment_partly_refunded", order_id=str(order.id))

    elif event_type == "payment.dispute.lost":
        # A chargeback the bank upheld: the money went back, so does the purchase.
        dispute = _entity(payload, "dispute")
        order = await _order_paid_by(db, dispute.get("payment_id") or payment_id)
        if order and order.status is PaymentStatus.ACTIVE:
            await _take_back(db, order, "dispute_lost")

    elif event_type.startswith("payment.dispute."):
        # Opened, under review, won: nothing changes for the student yet, but an
        # operator should know a payment is being argued over.
        log.warning("payment_disputed", razorpay_event=event_type)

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
