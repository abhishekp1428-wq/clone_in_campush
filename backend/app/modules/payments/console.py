"""Payments in the admin console: a student's payments, and the owner's refund.

Every operator role can see a student's payments (what was bought, when, the
payment id, any refund): it's what support needs to answer "I paid and nothing
happened". Only the owner's role can refund, and every refund is audited with
who did it and why.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import not_found
from app.db.models import PaymentOrder
from app.modules.payments import refunds, service
from app.modules.payments.schemas import AdminPaymentOut


async def payments_of(db: AsyncSession, user_id: uuid.UUID) -> list[AdminPaymentOut]:
    now = datetime.now(UTC)
    out = []
    for order, payment_id, refund in await service.payment_lines(db, user_id):
        line = await service.record_of(db, order, payment_id, refund, now)
        out.append(
            AdminPaymentOut(
                **line.model_dump(),
                refund_reason=refund.reason.value if refund else None,
                refund_note=refund.note if refund else None,
                refund_error=refund.error_code if refund else None,
            )
        )
    return out


async def refund(
    db: AsyncSession,
    gateway: refunds.Refunds,
    settings: Settings,
    order_id: uuid.UUID,
    admin_id: uuid.UUID,
    reason: str,
) -> list[AdminPaymentOut]:
    """Refunds a paid order in full; returns the student's payments as they now stand."""
    await refunds.refund_by_owner(
        db, gateway, order_id, admin_id, reason, simulate=settings.razorpay_simulate_local
    )
    order = await db.get(PaymentOrder, order_id, populate_existing=True)
    if order is None or order.user_id is None:
        raise not_found("payment_order_not_found", "That payment doesn't exist.")
    return await payments_of(db, order.user_id)
