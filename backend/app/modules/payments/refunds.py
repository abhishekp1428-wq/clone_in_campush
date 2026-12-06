"""Sending money back, and taking back what it bought.

Two kinds of refund, one way of making them:

* **The owner's**, from the admin console: a full refund of a paid order. Once
  Razorpay accepts it, what the order bought ends at once (``take_back``).
* **The server's own**, for a payment it can't deliver: a second payment for an
  order already paid, a plan paid for while another already runs, an account
  deleted between ordering and paying, an amount that doesn't match. Money is
  never kept for nothing, and nobody has to notice first.

Every refund is a ``payment_refunds`` row first (one per payment, so it can't
be made twice) and a Razorpay request second. A request that fails is retried
by the payments reconciler; a request whose answer was lost is found again
among the payment's refunds rather than asked for twice.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any, Protocol

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import conflict, not_found, service_unavailable
from app.core.logging import get_logger
from app.db.enums import (
    EntitlementSource,
    PaymentStatus,
    RefundReason,
    RefundStatus,
)
from app.db.models import Entitlement, PaymentOrder, PaymentRefund, SwapPack, User
from app.modules.engagement import invites
from app.modules.payments.razorpay import GatewayRefund, RazorpayError

log = get_logger(__name__)

#: Tries before a refund Razorpay keeps refusing is marked failed for the owner.
MAX_ATTEMPTS = 20
#: Refunds sent per reconciler run.
SEND_BATCH = 20


class Refunds(Protocol):
    """What sending a refund needs of Razorpay (``RazorpayGateway``)."""

    async def refund(
        self, payment_id: str, *, amount_paise: int, receipt: str
    ) -> GatewayRefund: ...

    async def payment_refunds(self, payment_id: str) -> list[GatewayRefund]: ...


async def record(
    db: AsyncSession,
    order: PaymentOrder,
    payment_id: str,
    reason: RefundReason,
    *,
    amount_paise: int | None = None,
    currency: str | None = None,
    admin_id: uuid.UUID | None = None,
    note: str | None = None,
) -> uuid.UUID | None:
    """Notes that `payment_id` is to be refunded in full: the order's price, or
    what the payment actually was when that differs. Once per payment: None
    when it already is. The caller commits, then sends it (``send``)."""
    refund_id: uuid.UUID | None = await db.scalar(
        insert(PaymentRefund)
        .values(
            order_id=order.id,
            razorpay_payment_id=payment_id,
            amount_paise=amount_paise if amount_paise is not None else order.amount_paise,
            currency=currency or order.currency,
            reason=reason,
            status=RefundStatus.PENDING,
            requested_by_admin_id=admin_id,
            note=note,
        )
        .on_conflict_do_nothing(index_elements=[PaymentRefund.razorpay_payment_id])
        .returning(PaymentRefund.id)
    )
    if refund_id is not None:
        record_audit(
            db,
            "payment.refund_recorded",
            actor_admin_id=admin_id,
            target_type="payment_order",
            target_id=order.id,
            details={"reason": reason.value, "payment_id": payment_id},
        )
        log.warning("payment_refund_recorded", order_id=str(order.id), reason=reason.value)
    return refund_id


def _simulated(refund: PaymentRefund) -> GatewayRefund:
    """Local development has no Razorpay account: a refund is simply done."""
    return GatewayRefund(
        id=f"rfnd_local_{refund.id.hex[:14]}",
        payment_id=refund.razorpay_payment_id,
        amount_paise=refund.amount_paise,
        status="processed",
    )


async def send(
    db: AsyncSession, gateway: Refunds, refund_id: uuid.UUID, *, simulate: bool = False
) -> PaymentRefund | None:
    """Asks Razorpay to make one pending refund, and records its answer. Commits.

    The row stays locked while Razorpay is asked, so the reconciler and a
    webhook can't both ask for the same refund.
    """
    refund = await db.scalar(
        select(PaymentRefund)
        .where(PaymentRefund.id == refund_id, PaymentRefund.status == RefundStatus.PENDING)
        .with_for_update(skip_locked=True)
    )
    if refund is None:
        await db.rollback()
        return None
    refund.attempts += 1
    made: GatewayRefund | None
    try:
        made = (
            _simulated(refund)
            if simulate
            else await gateway.refund(
                refund.razorpay_payment_id, amount_paise=refund.amount_paise, receipt=str(refund.id)
            )
        )
    except RazorpayError as exc:
        made = await _made_already(gateway, refund) if exc.code else None
        if made is None:
            refund.error_code = exc.code or "unreachable"
            if refund.attempts >= MAX_ATTEMPTS:
                refund.status = RefundStatus.FAILED
                log.error(
                    "payment_refund_gave_up",
                    refund_id=str(refund.id),
                    gateway_error=refund.error_code,
                )
    if made is not None:
        _accepted(refund, made)
    await db.commit()
    # Read back what was committed, so the caller can use it without a query
    # it isn't expecting.
    await db.refresh(refund)
    return refund


async def _made_already(gateway: Refunds, refund: PaymentRefund) -> GatewayRefund | None:
    """A refund Razorpay refused may be one it already made (our first request's
    answer lost on the way back): it then refuses the second as too much."""
    try:
        existing = await gateway.payment_refunds(refund.razorpay_payment_id)
    except RazorpayError:
        return None
    return next(
        (made for made in existing if made.amount_paise == refund.amount_paise),
        None,
    )


def _accepted(refund: PaymentRefund, made: GatewayRefund) -> None:
    refund.razorpay_refund_id = made.id
    refund.error_code = None
    if made.status == "processed":
        refund.status = RefundStatus.PROCESSED
        refund.processed_at = datetime.now(UTC)
    elif made.status == "failed":
        refund.status = RefundStatus.FAILED
    else:
        refund.status = RefundStatus.REQUESTED


async def send_due(db: AsyncSession, gateway: Refunds, *, simulate: bool = False) -> int:
    """Sends refunds still waiting for Razorpay (the reconciler's job, and right
    after a payment that can't be delivered). Returns how many Razorpay took."""
    due = list(
        (
            await db.scalars(
                select(PaymentRefund.id)
                .where(
                    PaymentRefund.status == RefundStatus.PENDING,
                    PaymentRefund.attempts < MAX_ATTEMPTS,
                )
                .order_by(PaymentRefund.created_at)
                .limit(SEND_BATCH)
            )
        ).all()
    )
    await db.rollback()
    taken = 0
    for refund_id in due:
        refund = await send(db, gateway, refund_id, simulate=simulate)
        if refund is not None and refund.status is not RefundStatus.PENDING:
            taken += 1
    return taken


async def settled(db: AsyncSession, refund_entity: dict[str, Any], *, failed: bool) -> None:
    """Razorpay's word that a refund went through, or didn't (its webhook)."""
    refund_id = refund_entity.get("id")
    payment_id = refund_entity.get("payment_id")
    if not refund_id and not payment_id:
        return
    found = await db.scalar(
        select(PaymentRefund)
        .where(
            (PaymentRefund.razorpay_refund_id == refund_id)
            if refund_id
            else (PaymentRefund.razorpay_payment_id == payment_id)
        )
        .with_for_update()
    )
    if found is None:
        # Made in Razorpay's dashboard, not here: the order still follows it
        # (see the webhook), there is just no row of ours to update.
        return
    if refund_id and found.razorpay_refund_id is None:
        found.razorpay_refund_id = str(refund_id)
    if failed:
        found.status = RefundStatus.FAILED
        found.error_code = "refund_failed"
        log.error("payment_refund_failed", refund_id=str(found.id))
    else:
        found.status = RefundStatus.PROCESSED
        found.processed_at = found.processed_at or datetime.now(UTC)


# --- taking back what a refund paid for -----------------------------------------------------------


async def take_back(db: AsyncSession, order: PaymentOrder, why: str) -> None:
    """A fully refunded, or charged-back, purchase ends: the plan stops now, and
    a pack's swaps come off the balance (as many as are left; spent ones are
    spent). Called with the order locked. Once per order: it is then REFUNDED."""
    now = datetime.now(UTC)
    order.status = PaymentStatus.REFUNDED
    if order.user_id is None:
        return
    taken: dict[str, Any] = {}
    if order.plan_id is not None and order.current_period_start is not None:
        # Granting stamps the plan and the order with the same moment, which is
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
    if order.plan_id is not None and not await a_purchase_stands(db, order.user_id, order.id):
        taken["invite_bonus"] = await invites.take_back_purchase_bonus(db, order.user_id)
    record_audit(
        db,
        "payment.taken_back",
        target_type="payment_order",
        target_id=order.id,
        details={"why": why, **taken},
    )


async def a_purchase_stands(db: AsyncSession, user_id: uuid.UUID, except_order: uuid.UUID) -> bool:
    found = await db.scalar(
        select(PaymentOrder.id)
        .where(
            PaymentOrder.user_id == user_id,
            PaymentOrder.id != except_order,
            PaymentOrder.status == PaymentStatus.ACTIVE,
            PaymentOrder.plan_id.is_not(None),
        )
        .limit(1)
    )
    return found is not None


# --- the owner's refund ---------------------------------------------------------------------------


async def refund_by_owner(
    db: AsyncSession,
    gateway: Refunds,
    order_id: uuid.UUID,
    admin_id: uuid.UUID,
    reason: str,
    *,
    simulate: bool = False,
) -> PaymentRefund:
    """Refunds a paid order in full and ends what it bought.

    What it bought ends only once Razorpay has accepted the refund: a refund
    that couldn't be asked for yet leaves the plan running, is retried by the
    reconciler, and Razorpay's webhook ends the plan when it goes through.
    """
    order = await db.get(PaymentOrder, order_id, with_for_update=True)
    if order is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    if order.status is not PaymentStatus.ACTIVE or not order.razorpay_payment_id:
        raise conflict("payment_not_refundable", "Only a paid order that stands can be refunded.")
    payment_id = order.razorpay_payment_id
    refund_id = await record(
        db, order, payment_id, RefundReason.OWNER, admin_id=admin_id, note=reason.strip()
    )
    if refund_id is None:
        raise conflict("payment_already_refunded", "This payment has a refund already.")
    await db.commit()

    sent = await send(db, gateway, refund_id, simulate=simulate)
    if sent is None or sent.status in (RefundStatus.PENDING, RefundStatus.FAILED):
        raise service_unavailable(
            "refund_not_sent",
            "Razorpay didn't take the refund just now. It's retried automatically; "
            "the plan ends once it goes through.",
        )
    order = await db.get(PaymentOrder, order_id, with_for_update=True, populate_existing=True)
    if (
        order is not None
        and order.status is PaymentStatus.ACTIVE
        and order.razorpay_payment_id == payment_id
    ):
        await take_back(db, order, "refunded_by_owner")
    record_audit(
        db,
        "admin.payment_refunded",
        actor_admin_id=admin_id,
        target_type="payment_order",
        target_id=order_id,
        details={"refund_id": str(sent.id), "amount_paise": sent.amount_paise},
    )
    await db.commit()
    return sent
