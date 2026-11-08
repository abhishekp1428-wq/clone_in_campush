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

INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


@dataclass(frozen=True)
class Receipt:
    to: str
    first_name: str | None
    plan_name: str
    days: int
    swaps: int | None
    messages: int | None
    feature_uses: int | None
    amount_paise: int
    currency: str
    paid_at: datetime
    valid_until: datetime
    payment_id: str
    order_id: str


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
    swaps = (
        "Unlimited swaps"
        if receipt.swaps is None
        else f"{receipt.swaps} swaps for the {receipt.days} days"
    )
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
    details = [
        ("Plan", f"{receipt.plan_name} ({receipt.days} days)"),
        ("Amount paid", amount),
        ("Paid on", _when(receipt.paid_at)),
        ("Active until", _when(receipt.valid_until)),
        ("Payment ID", receipt.payment_id),
        ("Order ID", receipt.order_id),
    ]
    included = _included(receipt)
    renewal = (
        "This was a one-time payment. Nothing renews by itself, so there's nothing "
        "to cancel: when it ends you're back on Free, and you can get it again "
        "whenever you like."
    )
    help_line = (
        "The payment was processed securely by Razorpay. If anything about it looks "
        "wrong, open Campus Crush and go to Profile, then Help."
    )

    text = "\n".join(
        [
            greeting,
            "",
            f"Thanks for getting {receipt.plan_name}. It's active now.",
            "",
            *(f"{label}: {value}" for label, value in details),
            "",
            "What's included:",
            *(f"- {line}" for line in included),
            "",
            renewal,
            "",
            help_line,
            "",
            "Campus Crush, by SixSevnSocials",
            "This is an automatic message; replies aren't read.",
        ]
    )

    rows = "".join(
        f'<tr><td style="padding:6px 12px 6px 0;color:#6b5b69">{escape(label)}</td>'
        f'<td style="padding:6px 0;font-weight:600">{escape(value)}</td></tr>'
        for label, value in details
    )
    items = "".join(f'<li style="margin:4px 0">{escape(line)}</li>' for line in included)
    html = (
        '<!doctype html><html><body style="margin:0;padding:24px;background:#faf6f8;'
        'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#2b1d2a">'
        '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;'
        'padding:28px">'
        f'<p style="margin:0 0 16px">{escape(greeting)}</p>'
        f'<p style="margin:0 0 20px;font-size:18px;font-weight:700">'
        f"Thanks for getting {escape(receipt.plan_name)}. It's active now.</p>"
        f'<table style="border-collapse:collapse;font-size:14px;margin:0 0 20px">{rows}</table>'
        '<p style="margin:0 0 6px;font-weight:600">What\'s included</p>'
        f'<ul style="margin:0 0 20px;padding-left:20px;font-size:14px">{items}</ul>'
        f'<p style="margin:0 0 12px;font-size:14px;color:#4a3a48">{escape(renewal)}</p>'
        f'<p style="margin:0 0 24px;font-size:14px;color:#4a3a48">{escape(help_line)}</p>'
        '<p style="margin:0;font-size:12px;color:#6b5b69">Campus Crush, by SixSevnSocials<br>'
        "This is an automatic message; replies aren't read.</p>"
        "</div></body></html>"
    )
    return OutgoingEmail(
        to=receipt.to,
        subject=f"Your {receipt.plan_name} is active · {amount} paid",
        text=text,
        html=html,
    )
