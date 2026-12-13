"""Sending the purchase confirmation email, once per payment.

The payment's own transaction emits ``payment.confirmed`` (``service._grant``),
so the email exists exactly when the plan does: a rolled-back grant sends
nothing. The outbox then delivers it here, retrying with backoff if the email
service is down, and never holding up or undoing the payment itself.

Delivery is at least once, so the order row records ``receipt_sent_at`` and a
second delivery finds it sent. No transaction is open while the email service
answers (the database ends one left idle for 30 s, which would leave a receipt
sent and unrecorded, to go out again), so a send is given up on after
``SEND_WITHIN_SECONDS``, sooner than the outbox lets another dispatcher take the
event over, and is retried.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime

from sqlalchemy import select, true, update

from app.core.logging import get_logger
from app.db.database import Database
from app.db.enums import PaymentStatus
from app.db.models import Plan, Profile, SwapPack, User
from app.db.models.payments import PaymentOrder
from app.infra.email import EmailSender
from app.infra.outbox import STALE_AFTER, OutboxDispatcher, OutboxMessage
from app.modules.payments.emails import Receipt, receipt_email

log = get_logger(__name__)

TOPIC = "payment.confirmed"
AGAIN_TOPIC = "payment.receipt_requested"

#: How long the email service gets to answer: under the outbox's lease, after which
#: another dispatcher takes the event over and would send it a second time.
SEND_WITHIN_SECONDS = STALE_AFTER.total_seconds() * 2 / 3


async def send_receipt(
    db_database: Database, sender: EmailSender, order_id: uuid.UUID, *, again: bool = False
) -> bool:
    """Sends the order's confirmation unless it was sent already (``again``: the
    student asked for it once more). True if sent now."""
    async with db_database.session() as db:
        order = await db.get(PaymentOrder, order_id)
        if order is None or order.status is not PaymentStatus.ACTIVE:
            return False
        if order.receipt_sent_at is not None and not again:
            return False
        user = await db.get(User, order.user_id)
        plan = await db.get(Plan, order.plan_id) if order.plan_id else None
        pack = await db.get(SwapPack, order.pack_id) if order.pack_id else None
        if (
            user is None
            or (plan is None and pack is None)
            or order.current_period_start is None
            or order.current_period_end is None
        ):
            log.error("receipt_order_incomplete", order_id=str(order.id))
            return False
        name = await db.scalar(select(Profile.name).where(Profile.user_id == user.id))
        first_name = name.split()[0] if name and name.split() else None
        days = round(
            (order.current_period_end - order.current_period_start).total_seconds() / 86400
        )
        email = receipt_email(
            Receipt(
                to=user.email,
                first_name=first_name,
                plan_name=plan.name if plan else (pack.name if pack else ""),
                days=days,
                swaps=plan.likes_per_period if plan else None,
                pack_swaps=pack.swaps if pack else None,
                swap_window_days=plan.quota_period_days if plan else None,
                messages=plan.message_allowance if plan else None,
                feature_uses=plan.feature_use_allowance if plan else None,
                amount_paise=order.amount_paise,
                currency=order.currency,
                paid_at=order.current_period_start,
                valid_until=order.current_period_end,
                payment_id=order.razorpay_payment_id or "",
                order_id=order.razorpay_order_id or "",
            )
        )
    # The session is closed: nothing is held while the email service answers.
    # A failure or a timeout raises: the outbox retries, and nothing is marked sent.
    async with asyncio.timeout(SEND_WITHIN_SECONDS):
        await sender.send(email)
    async with db_database.session() as db:
        await db.execute(
            update(PaymentOrder)
            .where(
                PaymentOrder.id == order_id,
                true() if again else PaymentOrder.receipt_sent_at.is_(None),
            )
            .values(receipt_sent_at=datetime.now(UTC))
        )
        await db.commit()
    log.info("receipt_sent", order_id=str(order_id))
    return True


def register(dispatcher: OutboxDispatcher, database: Database, sender: EmailSender) -> None:
    async def payment_confirmed(message: OutboxMessage) -> None:
        await send_receipt(database, sender, uuid.UUID(str(message.payload["orderId"])))

    async def receipt_requested(message: OutboxMessage) -> None:
        await send_receipt(database, sender, uuid.UUID(str(message.payload["orderId"])), again=True)

    dispatcher.register(TOPIC, payment_confirmed)
    # Settings → Payments → Email receipt (``service.request_receipt``).
    dispatcher.register(AGAIN_TOPIC, receipt_requested)
