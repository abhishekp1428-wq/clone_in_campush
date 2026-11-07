"""Tests for Razorpay signature verification and payment helpers (Phase 19)."""

from __future__ import annotations

import hashlib
import hmac

from app.modules.payments.razorpay import (
    verify_order_signature,
    verify_subscription_signature,
    verify_webhook_signature,
)

TEST_SECRET = "test_key_secret_12345"
TEST_WEBHOOK_SECRET = "test_webhook_secret_67890"


def test_order_signature_verification_succeeds_for_valid_signature() -> None:
    order_id = "order_123456"
    payment_id = "pay_789012"
    sig = hmac.new(
        TEST_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256
    ).hexdigest()

    assert verify_order_signature(order_id, payment_id, sig, TEST_SECRET) is True


def test_order_signature_verification_fails_for_tampered_signature() -> None:
    order_id = "order_123456"
    payment_id = "pay_789012"
    tampered_sig = "invalid_tampered_signature_hex"

    assert verify_order_signature(order_id, payment_id, tampered_sig, TEST_SECRET) is False


def test_a_non_ascii_signature_is_false_rather_than_an_error() -> None:
    assert verify_order_signature("order_1", "pay_1", "signatüre", TEST_SECRET) is False
    assert verify_subscription_signature("sub_1", "pay_1", "signatüre", TEST_SECRET) is False
    assert verify_webhook_signature(b"{}", "signatüre", TEST_WEBHOOK_SECRET) is False


def test_subscription_signature_verification_succeeds_for_valid_signature() -> None:
    subscription_id = "sub_123456"
    payment_id = "pay_789012"
    sig = hmac.new(
        TEST_SECRET.encode(), f"{payment_id}|{subscription_id}".encode(), hashlib.sha256
    ).hexdigest()

    assert verify_subscription_signature(subscription_id, payment_id, sig, TEST_SECRET) is True


def test_subscription_signature_verification_fails_for_tampered_signature() -> None:
    subscription_id = "sub_123456"
    payment_id = "pay_789012"
    tampered_sig = "bad_signature"

    assert (
        verify_subscription_signature(subscription_id, payment_id, tampered_sig, TEST_SECRET)
        is False
    )


def test_webhook_signature_verification_succeeds_for_valid_payload() -> None:
    raw_body = b'{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123"}}}}'
    sig = hmac.new(TEST_WEBHOOK_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()

    assert verify_webhook_signature(raw_body, sig, TEST_WEBHOOK_SECRET) is True


def test_webhook_signature_verification_fails_for_modified_body() -> None:
    raw_body = b'{"event":"payment.captured"}'
    sig = hmac.new(TEST_WEBHOOK_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()

    modified_body = b'{"event":"payment.captured","injected":true}'
    assert verify_webhook_signature(modified_body, sig, TEST_WEBHOOK_SECRET) is False
