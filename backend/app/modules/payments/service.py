"""Payments: checkout, delivering what was paid for, Razorpay's webhook, and
the reconciler.

How a payment travels:

1. The app asks for a checkout (``create_checkout``): the order is created at
   Razorpay and here, priced from the plan or pack row, and given a one-time
   link to our payment page (``handoff``).
2. The student pays on that page, in their phone's browser. The page sends
   back Razorpay's signed answer (``handoff_confirm``); separately, Razorpay
   tells the server itself (``handle_webhook``); and if both somehow fail, the
   reconciler asks Razorpay about unpaid orders (``reconcile``).
3. Each of the three reaches ``_deliver``, the one place a captured payment
   becomes what it bought, or goes back. Whichever arrives first delivers; the
   others find it done.

What can't be delivered is refunded automatically (``refunds``): money is never
kept for nothing.
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta, timezone
from typing import Any, Literal, Protocol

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
    RefundReason,
    SwapBonusReason,
)
from app.db.models import (
    Entitlement,
    PaymentOrder,
    PaymentRefund,
    PaymentWebhookEvent,
    Plan,
    QuotaPeriod,
    SwapPack,
    User,
)
from app.infra.outbox import emit
from app.modules.auth.reviewer import active_reviewer
from app.modules.engagement import invites
from app.modules.likes import bonuses
from app.modules.payments import handoff, refunds
from app.modules.payments.razorpay import (
    GatewayPayment,
    RazorpayError,
    RazorpayGateway,
    create_gateway_order_id,
    verify_order_signature,
    verify_webhook_signature,
)
from app.modules.payments.schemas import (
    CheckoutIn,
    CheckoutOut,
    FailureCode,
    HandoffView,
    OrderState,
    OrderStatusOut,
    PaymentRecordOut,
    RefundOut,
    SubscriptionOut,
    SwapPackOut,
)

log = get_logger(__name__)

# The column's width: `payment_webhook_events.event_id`.
_MAX_EVENT_ID = 100
_INDIA = timezone(timedelta(hours=5, minutes=30), "IST")
#: A student's history: the latest payments.
HISTORY_LIMIT = 50
#: Asks the outbox to email a receipt again (``receipts.AGAIN_TOPIC``).
RECEIPT_AGAIN = "payment.receipt_requested"

#: What became of a captured payment.
Delivery = Literal["delivered", "already", "refunding"]


def _period_duration(period: PlanPeriod) -> timedelta:
    if period == PlanPeriod.WEEK:
        return timedelta(days=7)
    return timedelta(days=30)


def _entity(payload: dict[str, Any], kind: str) -> dict[str, Any]:
    """The payment, refund or dispute inside a webhook, or nothing."""
    container = payload.get("payload")
    held = container.get(kind) if isinstance(container, dict) else None
    entity = held.get("entity") if isinstance(held, dict) else None
    return entity if isinstance(entity, dict) else {}


def _audit_record(event_type: str, payment: dict[str, Any]) -> dict[str, Any]:
    """What a webhook leaves behind: enough to trace a payment, and no more.

    The event itself carries the student's phone, email, UPI id and card digits.
    Razorpay keeps those; nothing here reads them, so they aren't copied.
    """
    return {
        "event": event_type,
        "order_id": payment.get("order_id"),
        "payment_id": payment.get("id"),
        "amount": payment.get("amount"),
        "currency": payment.get("currency"),
        "status": payment.get("status"),
    }


def failure_code(reason: object, source: object = "", code: object = "") -> FailureCode:
    """Why Razorpay says an attempt failed, from its machine-readable fields
    (never its prose, which is not ours to show)."""
    why = f"{reason or ''} {code or ''}".lower()
    if "cancel" in why:
        return "cancelled"
    if "timeout" in why or "timed_out" in why or "expired" in why:
        return "timed_out"
    if str(source or "").lower() == "bank" or any(
        word in why for word in ("declin", "insufficient", "limit", "risk")
    ):
        return "declined"
    return "failed"


# --- the catalogue --------------------------------------------------------------------------------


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


async def _name_of(db: AsyncSession, order: PaymentOrder) -> str:
    if order.pack_id is not None:
        pack = await db.get(SwapPack, order.pack_id)
        return pack.name if pack else "Swaps"
    plan = await db.get(Plan, order.plan_id)
    return plan.name if plan else "Plan"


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


# --- checkout -------------------------------------------------------------------------------------


async def create_checkout(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: CheckoutIn,
    settings: Settings,
    gateway: RazorpayGateway,
    email: str = "",
) -> CheckoutOut:
    """Creates the order (at Razorpay and here) and its one-time payment link."""
    # On a deployed server's test keys, a payment proves nothing: Razorpay's
    # test cards are public. Only the listed testers may go through — and a
    # payment gateway's reviewer, who is here precisely to watch a payment
    # happen and would otherwise be told payments aren't open, which reads as a
    # broken integration. That grant is deliberate, named and time-boxed
    # (auth/reviewer), so it stands in for the list rather than widening it.
    if not settings.checkout_open_to(email) and await active_reviewer(db, email) is None:
        raise conflict("payments_not_open", "Payments open soon. Free stays yours in the meantime.")
    if (body.plan_id is None) == (body.pack_id is None):
        raise unprocessable("invalid_purchase", "Choose a plan or a pack of swaps.")

    # The row carries the price the student is about to be charged; the app
    # never names one.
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
    now = datetime.now(UTC)

    # The same tap retried (a dropped connection): the same order, with a fresh
    # link, never a second order.
    existing = await db.scalar(
        select(PaymentOrder)
        .where(
            PaymentOrder.user_id == user_id,
            PaymentOrder.idempotency_key == body.idempotency_key,
        )
        .with_for_update()
    )
    if existing is not None:
        if (existing.plan_id or existing.pack_id) != product_id:
            raise unprocessable(
                "idempotency_key_reused", "That checkout was started for something else."
            )
        url, expires_at = handoff.issue(existing, settings, now)
        await db.commit()
        return _checkout_out(existing, url, expires_at, product_name)

    # One plan at a time. A second purchase would replace the first rather than
    # extend it, throwing away days already paid for; a student who wants more
    # swaps now has add-on packs.
    running = await _plan_running(db, user_id, now) if plan is not None else None
    if running is not None:
        held, until = running
        raise conflict(
            "plan_already_active",
            f"{held.name} is active until {until.astimezone(_INDIA):%d %b}.",
            "Out of swaps? Add a few to the plan you already have.",
        )
    if plan is not None:
        # And one unpaid plan at a time: choosing another plan ends the links of
        # the ones not paid for, so two plans can't both be paid by accident. A
        # page already open on one can still finish; that payment, arriving with
        # a plan already running, is refunded (``_deliver``).
        await db.execute(
            update(PaymentOrder)
            .where(
                PaymentOrder.user_id == user_id,
                PaymentOrder.plan_id.is_not(None),
                PaymentOrder.status == PaymentStatus.CREATED,
                PaymentOrder.handoff_expires_at > now,
            )
            .values(handoff_expires_at=now)
        )

    order_uuid = uuid.uuid4()
    if settings.razorpay_simulate_local:
        # Local development has no Razorpay account. The id is invented here and
        # the payment page simulates paying; config refuses this when deployed.
        razorpay_order_id = create_gateway_order_id()
    else:
        try:
            created = await gateway.create_order(
                amount_paise=price_paise,
                currency=currency,
                receipt=f"cc-{order_uuid.hex[:18]}",
                # Our id, so the order can be traced from Razorpay's dashboard.
                notes={"order": str(order_uuid), "item": product_id},
            )
        except RazorpayError as exc:
            raise service_unavailable(
                "payment_provider_unavailable",
                "Payments aren't available right now. Try again in a few minutes.",
            ) from exc
        razorpay_order_id = created.id

    order = PaymentOrder(
        id=order_uuid,
        user_id=user_id,
        plan_id=plan.id if plan else None,
        pack_id=pack.id if pack else None,
        provider=PaymentProvider.RAZORPAY,
        status=PaymentStatus.CREATED,
        amount_paise=price_paise,
        currency=currency,
        razorpay_order_id=razorpay_order_id,
        idempotency_key=body.idempotency_key,
    )
    url, expires_at = handoff.issue(order, settings, now)
    db.add(order)
    record_audit(
        db,
        "payment.checkout_started",
        actor_user_id=user_id,
        target_type="payment_order",
        target_id=order.id,
        details={"item": product_id, "amount_paise": price_paise},
    )
    await db.commit()
    return _checkout_out(order, url, expires_at, product_name)


def _checkout_out(order: PaymentOrder, url: str, expires_at: datetime, name: str) -> CheckoutOut:
    return CheckoutOut(
        order_id=order.id,
        pay_url=url,
        expires_at=expires_at,
        name=name,
        amount=order.amount_paise,
        currency=order.currency,
        plan_id=order.plan_id,
        pack_id=order.pack_id,
    )


# --- delivering what was paid for -----------------------------------------------------------------


async def _grant(
    db: AsyncSession, order: PaymentOrder, plan: Plan, payment_id: str, now: datetime, note: str
) -> None:
    """Marks `order` paid by `payment_id` and gives its student the plan."""
    assert order.user_id is not None
    valid_until = now + _period_duration(plan.period)
    order.razorpay_payment_id = payment_id
    order.status = PaymentStatus.ACTIVE
    order.current_period_start = now
    order.current_period_end = valid_until
    # What was paid for starts now, full. A period only closes by itself when the
    # plan changes, so without this, buying the same plan again would add days
    # and no swaps until that period ended.
    await db.execute(
        update(QuotaPeriod)
        .where(
            QuotaPeriod.user_id == order.user_id,
            QuotaPeriod.period_start <= now,
            QuotaPeriod.period_end > now,
        )
        .values(period_end=func.greatest(now, QuotaPeriod.period_start + timedelta(microseconds=1)))
    )
    # Anything still running ends (an operator's grant): one plan at a time.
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


async def _grant_pack(
    db: AsyncSession, order: PaymentOrder, pack: SwapPack, payment_id: str, now: datetime
) -> None:
    """Marks `order` paid and gives its student the swaps they bought.

    They land in the same ledger as swaps earned from invites and the ID card,
    and never expire. The ledger's key is (student, reason, ref) with ref this
    order, so they can only ever be added once.
    """
    assert order.user_id is not None
    order.razorpay_payment_id = payment_id
    order.status = PaymentStatus.ACTIVE
    # Swaps have no period: both ends are the moment they were bought.
    order.current_period_start = now
    order.current_period_end = now
    await bonuses.grant(
        db, order.user_id, SwapBonusReason.PURCHASED, pack.swaps, ref=str(order.id), at=now
    )


async def _refuse(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    reason: RefundReason,
    amount: object = None,
    currency: object = None,
) -> Delivery:
    """A captured payment that can't be delivered goes back, in full: what the
    payment actually was, which is the order's price unless Razorpay says not."""
    if order.status is PaymentStatus.CREATED:
        # Never delivered: the order ends here, paid and refunded.
        order.razorpay_payment_id = payment_id
        order.status = PaymentStatus.REFUNDED
    await refunds.record(
        db,
        order,
        payment_id,
        reason,
        amount_paise=amount if isinstance(amount, int) and amount > 0 else None,
        currency=currency if isinstance(currency, str) and len(currency) == 3 else None,
    )
    return "refunding"


async def _deliver(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    amount: object,
    currency: object,
    note: str,
) -> Delivery:
    """The one place a captured payment becomes what it bought, or goes back.

    Called with the order locked, by the payment page's confirmation, Razorpay's
    webhook and the reconciler alike, so whichever comes first delivers and the
    others find it done. The caller commits, then sends any refund recorded.
    """
    if order.razorpay_payment_id == payment_id and order.status is not PaymentStatus.CREATED:
        return "already"
    if order.status is not PaymentStatus.CREATED:
        # A second payment for an order already settled (two tabs, a retry that
        # went through twice): the first one counts, this one goes back.
        return await _refuse(db, order, payment_id, RefundReason.DUPLICATE, amount, currency)
    if amount != order.amount_paise or currency != order.currency:
        log.error("payment_amount_mismatch", order_id=str(order.id))
        return await _refuse(db, order, payment_id, RefundReason.AMOUNT_MISMATCH, amount, currency)
    if order.user_id is None:
        log.error("payment_for_deleted_account", order_id=str(order.id))
        return await _refuse(db, order, payment_id, RefundReason.ACCOUNT_DELETED)
    now = datetime.now(UTC)
    if order.plan_id is not None and await _plan_running(db, order.user_id, now) is not None:
        # Paid for a plan while another already runs (two plans paid at once):
        # granting it would throw away days already paid for.
        return await _refuse(db, order, payment_id, RefundReason.PLAN_CONFLICT)

    if order.pack_id is not None:
        pack = await db.get(SwapPack, order.pack_id)
        assert pack is not None  # packs and plans can't be deleted (RESTRICT)
        await _grant_pack(db, order, pack, payment_id, now)
        details: dict[str, Any] = {"pack": pack.id, "swaps": pack.swaps}
    else:
        plan = await db.get(Plan, order.plan_id)
        assert plan is not None
        await _grant(db, order, plan, payment_id, now, note=note)
        details = {"plan": plan.id}
    record_audit(
        db,
        "payment.delivered",
        actor_user_id=order.user_id,
        target_type="payment_order",
        target_id=order.id,
        details={**details, "payment_id": payment_id},
    )
    # The receipt goes out after this commits, never inside it.
    emit(db, "payment.confirmed", {"orderId": str(order.id)})
    return "delivered"


async def _send_refunds(db: AsyncSession, gateway: RazorpayGateway, settings: Settings) -> None:
    """Sends refunds just recorded, without failing what recorded them: one that
    can't be sent now is the reconciler's to retry."""
    try:
        await refunds.send_due(db, gateway, simulate=settings.razorpay_simulate_local)
    except Exception:
        await db.rollback()
        log.exception("payment_refund_send_failed")


async def confirm_payment(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    signature: str,
    settings: Settings,
    gateway: RazorpayGateway,
) -> Delivery:
    """The payment page's report of a payment, proven before it counts.

    Razorpay's signature ties the payment to this order, and Razorpay's own
    record of the payment says it was captured, and for how much. Then
    ``_deliver``, under the order's lock.
    """
    amount: object
    currency: object
    if settings.razorpay_simulate_local:
        amount, currency = order.amount_paise, order.currency
    else:
        key_secret = settings.razorpay_key_secret.get_secret_value()
        if not verify_order_signature(
            order.razorpay_order_id or "", payment_id, signature, key_secret
        ):
            raise bad_request("invalid_signature", "That payment couldn't be verified.")
        try:
            payment = await gateway.fetch_payment(payment_id)
        except RazorpayError as exc:
            raise service_unavailable(
                "payment_provider_unavailable",
                "We couldn't confirm the payment just now. If you were charged, it shows "
                "in the app within a few minutes.",
            ) from exc
        if payment.id != payment_id or payment.order_id != order.razorpay_order_id:
            raise bad_request("payment_mismatch", "That payment doesn't belong to this order.")
        if payment.status != "captured":
            # Authorised but not captured yet (a bank still working): Razorpay's
            # webhook delivers it once it is.
            raise AppError(
                409,
                "payment_processing",
                "Your bank is still confirming the payment. You don't need to pay again.",
            )
        amount, currency = payment.amount_paise, payment.currency

    locked = await db.get(PaymentOrder, order.id, with_for_update=True, populate_existing=True)
    if locked is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    delivery = await _deliver(
        db, locked, payment_id, amount, currency, note=f"Razorpay payment {payment_id}"
    )
    await db.commit()
    if delivery == "refunding":
        await _send_refunds(db, gateway, settings)
    return delivery


# --- the payment page -----------------------------------------------------------------------------


async def _linked(db: AsyncSession, settings: Settings, token: str, *, lock: bool) -> PaymentOrder:
    order = await handoff.find(db, settings, token, lock=lock)
    if order is None:
        raise not_found(
            "payment_link_not_found", "This payment link isn't valid. Start again in the app."
        )
    return order


async def _page_view(db: AsyncSession, order: PaymentOrder, settings: Settings) -> HandoffView:
    user = await db.get(User, order.user_id) if order.user_id else None
    return handoff.view(
        order, await _name_of(db, order), user.email if user else "", settings, datetime.now(UTC)
    )


async def handoff_view(db: AsyncSession, settings: Settings, token: str) -> HandoffView:
    """What the payment page shows. Opening it starts a new attempt, so the
    last attempt's failure is cleared and the app shows the payment as waiting."""
    order = await _linked(db, settings, token, lock=True)
    if order.status is PaymentStatus.CREATED and order.last_failure_code:
        order.last_failure_code = None
        order.last_failure_at = None
    shown = await _page_view(db, order, settings)
    await db.commit()
    return shown


async def handoff_confirm(
    db: AsyncSession,
    settings: Settings,
    gateway: RazorpayGateway,
    token: str,
    payment_id: str,
    signature: str,
) -> HandoffView:
    """The page's report of a payment Razorpay's checkout says it took."""
    order = await _linked(db, settings, token, lock=False)
    await confirm_payment(db, order, payment_id, signature, settings, gateway)
    refreshed = await db.get(PaymentOrder, order.id, populate_existing=True)
    if refreshed is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    return await _page_view(db, refreshed, settings)


async def handoff_failed(
    db: AsyncSession, settings: Settings, token: str, code: FailureCode
) -> None:
    """The page's word that an attempt failed, so the app can say why. Only a
    hint for the student's own screen: nothing is granted or refused on it."""
    order = await _linked(db, settings, token, lock=True)
    if order.status is PaymentStatus.CREATED:
        order.last_failure_code = code
        order.last_failure_at = datetime.now(UTC)
    await db.commit()


# --- what the student sees ------------------------------------------------------------------------


def _state(order: PaymentOrder, now: datetime) -> OrderState:
    if order.status is PaymentStatus.ACTIVE:
        return "paid"
    if order.status is PaymentStatus.REFUNDED:
        return "refunded"
    if order.status is not PaymentStatus.CREATED or not handoff.live(order, now):
        return "expired"
    return "failed" if order.last_failure_code else "pending"


def _refund_out(refund: PaymentRefund | None) -> RefundOut | None:
    if refund is None:
        return None
    return RefundOut(
        status=refund.status.value,
        amount=refund.amount_paise,
        currency=refund.currency,
        created_at=refund.created_at,
        processed_at=refund.processed_at,
    )


async def order_status(db: AsyncSession, user_id: uuid.UUID, order_id: uuid.UUID) -> OrderStatusOut:
    """Where one of the student's orders stands (the app asks while they pay)."""
    order = await db.scalar(
        select(PaymentOrder).where(PaymentOrder.id == order_id, PaymentOrder.user_id == user_id)
    )
    if order is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    state = _state(order, datetime.now(UTC))
    refund = (
        await db.scalar(
            select(PaymentRefund)
            .where(PaymentRefund.order_id == order.id)
            .order_by(PaymentRefund.created_at.desc())
            .limit(1)
        )
        if state == "refunded"
        else None
    )
    pack = await db.get(SwapPack, order.pack_id) if order.pack_id else None
    return OrderStatusOut(
        order_id=order.id,
        state=state,
        failure_code=_failure_of(order) if state in ("failed", "expired") else None,
        refunded_because=refund.reason.value if refund else None,
        name=await _name_of(db, order),
        plan_id=order.plan_id,
        pack_id=order.pack_id,
        amount=order.amount_paise,
        currency=order.currency,
        created_at=order.created_at,
        paid_at=order.current_period_start if state in ("paid", "refunded") else None,
        valid_until=order.current_period_end if state == "paid" and order.plan_id else None,
        swaps_added=pack.swaps if pack and state == "paid" else None,
    )


def _failure_of(order: PaymentOrder) -> FailureCode | None:
    code = order.last_failure_code
    if code in ("cancelled", "declined", "timed_out", "failed"):
        return code  # type: ignore[return-value]
    return None


async def payment_lines(
    db: AsyncSession, user_id: uuid.UUID
) -> list[tuple[PaymentOrder, str, PaymentRefund | None]]:
    """Every payment a student made: each order paid for, and any second
    payment that was sent back. Newest first."""
    orders = list(
        (
            await db.scalars(
                select(PaymentOrder)
                .where(
                    PaymentOrder.user_id == user_id,
                    PaymentOrder.razorpay_payment_id.is_not(None),
                )
                .order_by(PaymentOrder.created_at.desc())
                .limit(HISTORY_LIMIT)
            )
        ).all()
    )
    if not orders:
        return []
    found = list(
        (
            await db.scalars(
                select(PaymentRefund).where(PaymentRefund.order_id.in_([o.id for o in orders]))
            )
        ).all()
    )
    by_payment = {refund.razorpay_payment_id: refund for refund in found}
    lines: list[tuple[PaymentOrder, str, PaymentRefund | None]] = []
    for order in orders:
        paid_by = order.razorpay_payment_id or ""
        lines.append((order, paid_by, by_payment.get(paid_by)))
        lines.extend(
            (order, refund.razorpay_payment_id, refund)
            for refund in found
            if refund.order_id == order.id and refund.razorpay_payment_id != paid_by
        )
    return lines


async def history(db: AsyncSession, user_id: uuid.UUID) -> list[PaymentRecordOut]:
    """The student's payments, for Settings → Payments."""
    now = datetime.now(UTC)
    records = []
    for order, payment_id, refund in await payment_lines(db, user_id):
        records.append(await record_of(db, order, payment_id, refund, now))
    return records


async def record_of(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    refund: PaymentRefund | None,
    now: datetime,
) -> PaymentRecordOut:
    # A second payment for one order is its own line: refunded, from when it was made.
    second = payment_id != order.razorpay_payment_id
    return PaymentRecordOut(
        order_id=order.id,
        name=await _name_of(db, order),
        state="refunded" if second else _state(order, now),
        amount=order.amount_paise,
        currency=order.currency,
        created_at=refund.created_at if second and refund else order.created_at,
        paid_at=refund.created_at if second and refund else order.current_period_start,
        payment_id=payment_id,
        refund=_refund_out(refund),
    )


async def request_receipt(db: AsyncSession, user_id: uuid.UUID, order_id: uuid.UUID) -> None:
    """Emails a paid order's receipt again."""
    order = await db.scalar(
        select(PaymentOrder).where(PaymentOrder.id == order_id, PaymentOrder.user_id == user_id)
    )
    if order is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    if order.status is not PaymentStatus.ACTIVE:
        raise conflict("receipt_unavailable", "Only a payment that went through has a receipt.")
    emit(db, RECEIPT_AGAIN, {"orderId": str(order.id)})
    await db.commit()


async def get_subscription(db: AsyncSession, user_id: uuid.UUID) -> SubscriptionOut:
    """The paid plan the student holds now, if any."""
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
        .limit(1)
    )
    if entitlement is None:
        return SubscriptionOut(active=False)
    plan = await db.get(Plan, entitlement.plan_id)
    return SubscriptionOut(
        active=True,
        plan_id=entitlement.plan_id,
        plan_name=plan.name if plan else None,
        valid_until=entitlement.valid_until,
    )


# --- Razorpay's webhook ---------------------------------------------------------------------------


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


async def _order_for(db: AsyncSession, razorpay_order_id: object) -> PaymentOrder | None:
    order: PaymentOrder | None = await db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.razorpay_order_id == str(razorpay_order_id))
        .with_for_update()
    )
    return order


async def handle_webhook(
    db: AsyncSession,
    raw_body: bytes,
    signature_header: str | None,
    event_id_header: str | None,
    payload: dict[str, Any],
    settings: Settings,
    gateway: RazorpayGateway,
) -> dict[str, str]:
    """Processes Razorpay's events, once each.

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
    order_id = entity.get("order_id")
    payment_id = entity.get("id")

    # Claiming the event is one statement, so two copies landing together can't
    # both pass a check and then collide: the second waits, and finds it taken.
    claimed = await db.scalar(
        insert(PaymentWebhookEvent)
        .values(
            event_id=event_id,
            event_type=event_type,
            payload=_audit_record(event_type, entity),
            processed_at=datetime.now(UTC),
        )
        .on_conflict_do_nothing(index_elements=[PaymentWebhookEvent.event_id])
        .returning(PaymentWebhookEvent.id)
    )
    if claimed is None:
        return {"status": "already_processed"}

    delivery: Delivery | None = None
    if event_type in ("payment.captured", "order.paid") and order_id and payment_id:
        # Razorpay telling the server directly: what was bought is the student's
        # even if their browser closed before the page could confirm.
        order = await _order_for(db, order_id)
        if order is not None:
            delivery = await _deliver(
                db,
                order,
                str(payment_id),
                entity.get("amount"),
                entity.get("currency"),
                note=f"Razorpay payment {payment_id} (webhook {event_id})",
            )

    elif event_type == "payment.failed" and order_id:
        # Why an attempt failed, for the app to say. The order stays open: the
        # student can try again while its link lasts.
        order = await _order_for(db, order_id)
        if order is not None and order.status is PaymentStatus.CREATED:
            order.last_failure_code = failure_code(
                entity.get("error_reason"), entity.get("error_source"), entity.get("error_code")
            )
            order.last_failure_at = datetime.now(UTC)

    elif event_type in ("refund.processed", "refund.failed"):
        refund = _entity(payload, "refund")
        failed = event_type == "refund.failed"
        await refunds.settled(db, refund, failed=failed)
        # Money returned in full takes back what it bought, whoever refunded it
        # (here or in Razorpay's dashboard). A partial refund is a goodwill
        # gesture: the purchase stands.
        order = await _order_paid_by(db, refund.get("payment_id") or payment_id)
        if not failed and order and order.status is PaymentStatus.ACTIVE:
            if _fully_refunded(order, entity, refund):
                await refunds.take_back(db, order, "refunded")
            else:
                log.warning("payment_partly_refunded", order_id=str(order.id))

    elif event_type == "payment.dispute.lost":
        # A chargeback the bank upheld: the money went back, so does the purchase.
        dispute = _entity(payload, "dispute")
        order = await _order_paid_by(db, dispute.get("payment_id") or payment_id)
        if order and order.status is PaymentStatus.ACTIVE:
            await refunds.take_back(db, order, "dispute_lost")

    elif event_type.startswith("payment.dispute."):
        # Opened, under review, won: nothing changes for the student yet, but an
        # operator should know a payment is being argued over.
        log.warning("payment_disputed", razorpay_event=event_type)

    await db.commit()
    if delivery == "refunding":
        await _send_refunds(db, gateway, settings)
    return {"status": "ok"}


# --- reconciliation -------------------------------------------------------------------------------

#: Orders still unpaid this long after checkout are asked about at Razorpay. The
#: webhook is the safety net for a page closed before it could confirm; this is
#: the net under the net, for a webhook that never came.
RECONCILE_AFTER = timedelta(minutes=20)
RECONCILE_WITHIN = timedelta(days=3)
RECONCILE_BATCH = 50


class Reconciles(refunds.Refunds, Protocol):
    """What the reconciler needs of Razorpay (``RazorpayGateway``)."""

    async def order_payments(self, order_id: str) -> list[GatewayPayment]: ...


async def reconcile(db: AsyncSession, gateway: Reconciles, settings: Settings) -> int:
    """Delivers orders whose payment Razorpay captured but nobody confirmed, and
    sends refunds still waiting. Returns how many payments it settled."""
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
    settled = 0
    for order_id in stale:
        order = await db.get(PaymentOrder, order_id)
        if order is None or order.razorpay_order_id is None:
            continue
        razorpay_order_id = order.razorpay_order_id
        # Razorpay is asked with no transaction open, so a slow answer holds no
        # connection or lock.
        await db.rollback()
        try:
            payments = await gateway.order_payments(razorpay_order_id)
        except RazorpayError:
            break  # Razorpay is away: the next run tries again
        captured = [p for p in payments if p.status == "captured"]
        if not captured:
            continue
        order = await db.get(PaymentOrder, order_id, with_for_update=True, populate_existing=True)
        if order is None:
            continue
        # Every captured payment: the first delivers, any other goes back.
        for payment in captured:
            delivery = await _deliver(
                db,
                order,
                payment.id,
                payment.amount_paise,
                payment.currency,
                note=f"Razorpay payment {payment.id} (reconciled)",
            )
            if delivery != "already":
                settled += 1
                log.warning("payment_reconciled", order_id=str(order.id), delivery=delivery)
        await db.commit()
    await refunds.send_due(db, gateway, simulate=settings.razorpay_simulate_local)
    return settled
