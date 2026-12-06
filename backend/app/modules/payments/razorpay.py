"""Razorpay integration: signatures, checkout payloads, and webhook verification (Phase 19).

All signature verification uses constant-time comparison (hmac.compare_digest).
Secrets are never logged.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import uuid
from dataclasses import dataclass

import requests

from app.core.config import Settings
from app.core.logging import get_logger

log = get_logger(__name__)


def _same_signature(expected: str, signature: str) -> bool:
    """Constant time, and never an error: ``compare_digest`` raises on a non-ASCII
    string, and these come straight from a request anyone can send."""
    return hmac.compare_digest(expected.encode(), signature.encode("utf-8", "replace"))


def verify_order_signature(order_id: str, payment_id: str, signature: str, secret: str) -> bool:
    """Verifies Razorpay Checkout signature for an Order (order_id|payment_id)."""
    message = f"{order_id}|{payment_id}".encode()
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return _same_signature(expected, signature)


def verify_webhook_signature(raw_body: bytes, signature: str, webhook_secret: str) -> bool:
    """Verifies the X-Razorpay-Signature header against the raw webhook request body."""
    expected = hmac.new(webhook_secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return _same_signature(expected, signature)


def create_gateway_order_id() -> str:
    """Generates an order id for test/local mode."""
    return f"order_{uuid.uuid4().hex[:14]}"


# --- the gateway -------------------------------------------------------------------------------

API_BASE = "https://api.razorpay.com/v1"
TIMEOUT_SECONDS = 15


class RazorpayError(Exception):
    """Razorpay could not be reached, or refused the request.

    ``code`` is Razorpay's own error code when it refused (``BAD_REQUEST_ERROR``
    and the like), empty when it couldn't be reached.
    """

    def __init__(self, message: str, code: str = "") -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class GatewayOrder:
    """An order that exists at Razorpay, which Checkout can be opened against."""

    id: str
    amount_paise: int
    currency: str


@dataclass(frozen=True)
class GatewayPayment:
    id: str
    order_id: str | None
    amount_paise: int
    currency: str
    status: str


@dataclass(frozen=True)
class GatewayRefund:
    id: str
    payment_id: str
    amount_paise: int
    # pending, processed or failed
    status: str


def _refund(item: dict[str, object]) -> GatewayRefund:
    return GatewayRefund(
        id=str(item["id"]),
        payment_id=str(item["payment_id"]),
        amount_paise=int(str(item["amount"])),
        status=str(item.get("status") or "pending"),
    )


class RazorpayGateway:
    """Creates orders at Razorpay over its REST API.

    The order has to exist at Razorpay before Checkout opens: a payment made
    without a real ``order_id`` cannot be captured and is refunded
    automatically, so a locally invented id loses the money and leaves the
    entitlement unverifiable. The id also goes into the signature the payment
    is later checked against.
    """

    def __init__(self, settings: Settings) -> None:
        self._key_id = settings.razorpay_key_id
        self._key_secret = settings.razorpay_key_secret.get_secret_value()

    async def create_order(
        self, *, amount_paise: int, currency: str, receipt: str, notes: dict[str, str]
    ) -> GatewayOrder:
        def _create() -> GatewayOrder:
            response = requests.post(
                f"{API_BASE}/orders",
                json={
                    "amount": amount_paise,
                    "currency": currency,
                    # Our own reference, so a payment can be reconciled back to
                    # the row that asked for it.
                    "receipt": receipt,
                    "notes": notes,
                },
                auth=(self._key_id, self._key_secret),
                timeout=TIMEOUT_SECONDS,
            )
            if response.status_code >= 400:
                # The body can quote the amount and the key id; neither the
                # secret nor the student's details are logged.
                log.error(
                    "razorpay_order_failed",
                    status=response.status_code,
                    error=_described(response),
                )
                raise RazorpayError(f"Razorpay refused the order ({response.status_code})")
            body = response.json()
            return GatewayOrder(
                id=str(body["id"]),
                amount_paise=int(body["amount"]),
                currency=str(body["currency"]),
            )

        try:
            return await asyncio.to_thread(_create)
        except RazorpayError:
            raise
        except (requests.RequestException, ValueError, KeyError) as exc:
            log.error("razorpay_unreachable", error_type=type(exc).__name__)
            raise RazorpayError("Razorpay could not be reached") from exc

    async def fetch_payment(self, payment_id: str) -> GatewayPayment:
        """Fetch authoritative payment details directly from Razorpay."""

        def _fetch() -> GatewayPayment:
            response = requests.get(
                f"{API_BASE}/payments/{payment_id}",
                auth=(self._key_id, self._key_secret),
                timeout=TIMEOUT_SECONDS,
            )

            if response.status_code >= 400:
                log.error(
                    "razorpay_payment_fetch_failed",
                    status=response.status_code,
                    error=_described(response),
                )
                raise RazorpayError(f"Could not verify Razorpay payment ({response.status_code})")

            body = response.json()
            return GatewayPayment(
                id=str(body["id"]),
                order_id=body.get("order_id"),
                amount_paise=int(body["amount"]),
                currency=str(body["currency"]),
                status=str(body["status"]),
            )

        try:
            return await asyncio.to_thread(_fetch)
        except RazorpayError:
            raise
        except (requests.RequestException, ValueError, KeyError) as exc:
            log.error(
                "razorpay_payment_fetch_error",
                error_type=type(exc).__name__,
            )
            raise RazorpayError("Could not verify Razorpay payment") from exc

    async def order_payments(self, order_id: str) -> list[GatewayPayment]:
        """Every payment Razorpay holds against one of our orders."""

        def _fetch() -> list[GatewayPayment]:
            response = requests.get(
                f"{API_BASE}/orders/{order_id}/payments",
                auth=(self._key_id, self._key_secret),
                timeout=TIMEOUT_SECONDS,
            )
            if response.status_code >= 400:
                log.error(
                    "razorpay_order_payments_failed",
                    status=response.status_code,
                    error=_described(response),
                )
                raise RazorpayError(f"Could not list the order's payments ({response.status_code})")
            return [
                GatewayPayment(
                    id=str(item["id"]),
                    order_id=item.get("order_id"),
                    amount_paise=int(item["amount"]),
                    currency=str(item["currency"]),
                    status=str(item["status"]),
                )
                for item in response.json().get("items", [])
            ]

        try:
            return await asyncio.to_thread(_fetch)
        except RazorpayError:
            raise
        except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError) as exc:
            log.error("razorpay_order_payments_error", error_type=type(exc).__name__)
            raise RazorpayError("Could not list the order's payments") from exc

    async def refund(self, payment_id: str, *, amount_paise: int, receipt: str) -> GatewayRefund:
        """Sends a payment's money back, in full, at normal speed.

        ``receipt`` is our refund row's id: Razorpay shows it beside the refund,
        which is how one is traced back to why it was made.
        """

        def _create() -> GatewayRefund:
            response = requests.post(
                f"{API_BASE}/payments/{payment_id}/refund",
                json={"amount": amount_paise, "speed": "normal", "receipt": receipt[:40]},
                auth=(self._key_id, self._key_secret),
                timeout=TIMEOUT_SECONDS,
            )
            if response.status_code >= 400:
                log.error(
                    "razorpay_refund_failed",
                    status=response.status_code,
                    error=_described(response),
                )
                raise RazorpayError(
                    f"Razorpay refused the refund ({response.status_code})",
                    code=_error_code(response),
                )
            return _refund(response.json())

        try:
            return await asyncio.to_thread(_create)
        except RazorpayError:
            raise
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            log.error("razorpay_refund_unreachable", error_type=type(exc).__name__)
            raise RazorpayError("Razorpay could not be reached") from exc

    async def payment_refunds(self, payment_id: str) -> list[GatewayRefund]:
        """Every refund Razorpay holds against a payment: how a refund asked for
        once, whose answer was lost, is found again instead of asked for twice."""

        def _fetch() -> list[GatewayRefund]:
            response = requests.get(
                f"{API_BASE}/payments/{payment_id}/refunds",
                auth=(self._key_id, self._key_secret),
                timeout=TIMEOUT_SECONDS,
            )
            if response.status_code >= 400:
                log.error(
                    "razorpay_refund_list_failed",
                    status=response.status_code,
                    error=_described(response),
                )
                raise RazorpayError(
                    f"Could not list the payment's refunds ({response.status_code})",
                    code=_error_code(response),
                )
            return [_refund(item) for item in response.json().get("items", [])]

        try:
            return await asyncio.to_thread(_fetch)
        except RazorpayError:
            raise
        except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError) as exc:
            log.error("razorpay_refund_list_error", error_type=type(exc).__name__)
            raise RazorpayError("Could not list the payment's refunds") from exc


def _error_code(response: requests.Response) -> str:
    """Razorpay's machine-readable error code, if it sent one."""
    try:
        return str(response.json().get("error", {}).get("code") or "")[:64]
    except (ValueError, AttributeError):
        return ""


def _described(response: requests.Response) -> str:
    """Razorpay's own description of the refusal, if it sent one."""
    try:
        error = response.json().get("error", {})
        return str(error.get("description") or error.get("code") or "")[:200]
    except ValueError:
        return ""
