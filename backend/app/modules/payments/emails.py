"""The purchase confirmation email.

Built from the order and the plan row, so it states exactly what was paid and
what the plan gives: an amount or an allowance can't drift from the truth.
Times are India time, where the students are.

It is a confirmation of payment, not a tax invoice: Campus Crush issues no GST
invoices, so it says neither "invoice" nor "tax".
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html import escape

from app.infra.email import OutgoingEmail
from app.infra.email_layout import (
    FONT,
    LINE,
    MUTED,
    TEXT,
    document,
    heading,
    paragraph,
    plain,
)

INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


@dataclass(frozen=True)
class Receipt:
    to: str
    first_name: str | None
    plan_name: str
    days: int
    swaps: int | None
    #: How often those swaps refill, when that isn't the whole plan. Crush+ is
    #: bought for thirty days and refills fifteen a week, so a receipt saying
    #: "15 swaps for the 30 days" would read as a worse deal than it is.
    swap_window_days: int | None
    messages: int | None
    feature_uses: int | None
    amount_paise: int
    currency: str
    paid_at: datetime
    valid_until: datetime
    payment_id: str
    order_id: str
    #: Set instead of the plan fields when the payment bought a pack of add-on
    #: swaps: they are kept, not rented, so there is no period and nothing ends.
    pack_swaps: int | None = None


def _when(moment: datetime) -> str:
    """ "8 Nov 2026, 9:41 PM IST"."""
    local = moment.astimezone(INDIA)
    hour = local.strftime("%I").lstrip("0") or "12"
    return f"{local.day} {local:%b %Y}, {hour}:{local:%M %p} IST"


def _amount(paise: int, currency: str) -> str:
    rupees, rest = divmod(paise, 100)
    symbol = "₹" if currency == "INR" else f"{currency} "
    return f"{symbol}{rupees}" if rest == 0 else f"{symbol}{rupees}.{rest:02d}"


def _included(receipt: Receipt) -> list[str]:
    if receipt.pack_swaps is not None:
        return [
            f"{receipt.pack_swaps} swaps, added to your account",
            "They never expire",
            "They are spent after whatever your plan gives you",
        ]
    if receipt.swaps is None:
        swaps = "Unlimited swaps"
    elif receipt.swap_window_days and receipt.swap_window_days < receipt.days:
        every = receipt.days // receipt.swap_window_days
        swaps = (
            f"{receipt.swaps * every} swaps across the {receipt.days} days — {receipt.swaps} a week"
        )
    else:
        swaps = f"{receipt.swaps} swaps for the {receipt.days} days"
    chat = "Unlimited chat" if receipt.messages is None else f"{receipt.messages} messages"
    rooms = (
        "Every room and game, unlimited"
        if receipt.feature_uses is None
        else f"{receipt.feature_uses} goes at the rooms and games"
    )
    return [swaps, "See everyone who likes you", chat, rooms]


def receipt_email(receipt: Receipt) -> OutgoingEmail:
    amount = _amount(receipt.amount_paise, receipt.currency)
    greeting = f"Hi {receipt.first_name}," if receipt.first_name else "Hi,"
    bought = (
        receipt.plan_name
        if receipt.pack_swaps is not None
        else f"{receipt.plan_name} ({receipt.days} days)"
    )
    details = [
        ("Bought", bought),
        ("Amount paid", amount),
        ("Paid on", _when(receipt.paid_at)),
        *([] if receipt.pack_swaps is not None else [("Active until", _when(receipt.valid_until))]),
        ("Payment ID", receipt.payment_id),
        ("Order ID", receipt.order_id),
    ]
    included = _included(receipt)
    renewal = (
        "This was a one-time payment. The swaps are yours to keep and don't expire."
        if receipt.pack_swaps is not None
        else (
            "This was a one-time payment. Nothing renews by itself, so there's nothing "
            "to cancel: when it ends you're back on Free, and you can get it again "
            "whenever you like."
        )
    )
    help_line = (
        "The payment was processed securely by Razorpay. If anything about it looks "
        "wrong, open Campus Crush and go to Profile, then Help."
    )

    text = plain(
        [
            greeting,
            "",
            (
                f"Thanks for getting {receipt.plan_name}. They're on your account now."
                if receipt.pack_swaps is not None
                else f"Thanks for getting {receipt.plan_name}. It's active now."
            ),
            "",
            *(f"{label}: {value}" for label, value in details),
            "",
            "What's included:",
            *(f"- {line}" for line in included),
            "",
            renewal,
            "",
            help_line,
        ]
    )

    rows = "".join(
        f'<tr><td style="padding:7px 14px 7px 0;font-family:{FONT};font-size:14px;'
        f'line-height:1.4;color:{MUTED};white-space:nowrap">{escape(label)}</td>'
        f'<td style="padding:7px 0;font-family:{FONT};font-size:14px;line-height:1.4;'
        f'font-weight:600;color:{TEXT};word-break:break-all">{escape(value)}</td></tr>'
        for label, value in details
    )
    items = "".join(
        f'<li style="margin:0 0 6px;font-family:{FONT};font-size:14px;line-height:1.5;'
        f'color:{TEXT}">{escape(line)}</li>'
        for line in included
    )
    body = (
        paragraph(greeting)
        + heading(f"Thanks for getting {receipt.plan_name}. It's active now.")
        + f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        f'style="width:100%;border-collapse:collapse;margin:0 0 20px;border-top:1px solid {LINE};'
        f'border-bottom:1px solid {LINE}">{rows}</table>'
        + f'<p style="margin:0 0 8px;font-family:{FONT};font-size:14px;font-weight:700;'
        f'color:{TEXT}">What&#39;s included</p>'
        + f'<ul style="margin:0 0 20px;padding-left:20px">{items}</ul>'
        + paragraph(renewal, muted=True, size=13)
        + paragraph(help_line, muted=True, size=13)
    )
    html = document(
        title=f"Your {receipt.plan_name} is active",
        preheader=(
            f"{amount} paid. {receipt.pack_swaps} swaps added."
            if receipt.pack_swaps is not None
            else f"{amount} paid. Active until {_when(receipt.valid_until)}."
        ),
        body=body,
    )
    return OutgoingEmail(
        to=receipt.to,
        subject=(
            f"{receipt.pack_swaps} swaps added · {amount} paid"
            if receipt.pack_swaps is not None
            else f"Your {receipt.plan_name} is active · {amount} paid"
        ),
        text=text,
        html=html,
    )
