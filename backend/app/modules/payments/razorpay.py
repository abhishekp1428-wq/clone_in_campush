"""Razorpay integration: signatures, checkout payloads, and webhook verification (Phase 19).

All signature verification uses constant-time comparison (hmac.compare_digest).
Secrets are never logged.
"""

from __future__ import annotations

import hashlib
import hmac
import uuid


def verify_order_signature(order_id: str, payment_id: str, signature: str, secret: str) -> bool:
    """Verifies Razorpay Checkout signature for an Order (order_id|payment_id)."""
    message = f"{order_id}|{payment_id}".encode()
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_subscription_signature(
    subscription_id: str, payment_id: str, signature: str, secret: str
) -> bool:
    """Verifies Razorpay Checkout signature for a Subscription (payment_id|subscription_id)."""
    message = f"{payment_id}|{subscription_id}".encode()
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_webhook_signature(raw_body: bytes, signature: str, webhook_secret: str) -> bool:
    """Verifies the X-Razorpay-Signature header against the raw webhook request body."""
    expected = hmac.new(webhook_secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def create_gateway_order_id() -> str:
    """Generates an order id for test/local mode."""
    return f"order_{uuid.uuid4().hex[:14]}"


def create_gateway_subscription_id() -> str:
    """Generates a subscription id for test/local mode."""
    return f"sub_{uuid.uuid4().hex[:14]}"
