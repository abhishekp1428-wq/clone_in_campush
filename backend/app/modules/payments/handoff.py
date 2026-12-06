"""The one-time link from the app to our payment page.

Razorpay won't let its checkout run inside an app that isn't on the Play
Store, so the app never pays: it asks for a checkout, gets a link to our own
payment page, and the phone opens it in its browser (the app opens every host
but its own there). The student pays on the page; the app only watches the
order.

The browser has none of the app's cookies, so the link itself is the key:

* 32 random bytes, carried in the URL's fragment (``#t=…``), which browsers
  never send to a server: it is in no request line, no access log and no
  Referer header. The page reads it and sends it in a request body.
* Stored only as a keyed scramble (``handoff_token_hash``), so the database
  alone opens nothing.
* Good for one order, for 30 minutes. Asking for the same checkout again makes
  a new link and the old one stops working; buying a different plan ends the
  links of the student's other unpaid plans.
* It can pay for that order and nothing else, and paying is still proven by
  Razorpay's signature and Razorpay's own record of the payment.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import keyed_hash
from app.db.enums import PaymentStatus
from app.db.models import PaymentOrder
from app.modules.payments.schemas import HandoffCheckout, HandoffState, HandoffView

#: How long a link can be used to start paying.
LINK_LIFETIME = timedelta(minutes=30)


def _hash(settings: Settings, token: str) -> str:
    return keyed_hash(settings.auth_secret.get_secret_value(), "payment-link", token)


def issue(order: PaymentOrder, settings: Settings, now: datetime) -> tuple[str, datetime]:
    """Gives `order` a fresh link (any earlier one stops working). The caller
    commits. Returns the link and when it expires."""
    token = secrets.token_urlsafe(32)
    order.handoff_token_hash = _hash(settings, token)
    order.handoff_expires_at = now + LINK_LIFETIME
    return f"{settings.effective_payment_page_url}#t={token}", order.handoff_expires_at


def live(order: PaymentOrder, now: datetime) -> bool:
    """Whether the order's link can still be used to start paying."""
    return order.handoff_expires_at is not None and now < order.handoff_expires_at


async def find(
    db: AsyncSession, settings: Settings, token: str, *, lock: bool = False
) -> PaymentOrder | None:
    """The order a link is for, whether or not it has expired."""
    query = select(PaymentOrder).where(PaymentOrder.handoff_token_hash == _hash(settings, token))
    if lock:
        query = query.with_for_update()
    order: PaymentOrder | None = await db.scalar(query)
    return order


def account_hint(email: str) -> str:
    """Enough of the address for a student to recognise their own account, and
    no more: whoever holds the link shouldn't learn it."""
    local, _, domain = email.partition("@")
    return f"{local[:2]}…@{domain}" if domain else "your account"


def state_of(order: PaymentOrder, now: datetime) -> HandoffState:
    if order.status is PaymentStatus.ACTIVE:
        return "paid"
    if order.status is PaymentStatus.REFUNDED:
        return "refunded"
    if order.status is PaymentStatus.CREATED and order.user_id is not None and live(order, now):
        return "ready"
    return "expired"


def view(
    order: PaymentOrder, name: str, email: str, settings: Settings, now: datetime
) -> HandoffView:
    state = state_of(order, now)
    return HandoffView(
        state=state,
        name=name,
        amount=order.amount_paise,
        currency=order.currency,
        account_hint=account_hint(email),
        expires_at=order.handoff_expires_at or now,
        # What Razorpay's checkout needs, only while the order can be paid.
        checkout=HandoffCheckout(
            key_id=settings.razorpay_key_id,
            razorpay_order_id=order.razorpay_order_id or "",
            simulated=settings.razorpay_simulate_local,
        )
        if state == "ready" and order.razorpay_order_id
        else None,
    )
