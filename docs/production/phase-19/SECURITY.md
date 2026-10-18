# Phase 19 security (payments)

## The one rule

An entitlement is granted only for a payment Razorpay signed. Everything else
follows from that.

```
plan row (price)  →  order created AT Razorpay  →  Checkout  →
  signature over "<order_id>|<payment_id>"  →  compare_digest  →  entitlement
```

Every arrow is server-side except Checkout itself.

## What was wrong, and why it mattered

`payment_id` arrives in the request body. Treating a `pay_test`/`pay_demo`
prefix as "simulated" meant the client chose whether its own payment was real:

```python
is_simulated = body.payment_id.startswith("pay_test") or ...   # removed
```

Any student could `POST /v1/payments/verify` with
`{"paymentId": "pay_test_x", "signature": "0"}` and receive Crush+, in
production. Only `app_env == "local"` may now skip the signature, and nothing
in the payload influences that decision.

## Signature verification

- Orders: HMAC-SHA256 over `order_id|payment_id`.
- Subscriptions: HMAC-SHA256 over `payment_id|subscription_id`.
- Webhooks: HMAC-SHA256 over the **raw request body**, against
  `RAZORPAY_WEBHOOK_SECRET`.
- All three compare with `hmac.compare_digest`, so a wrong signature cannot be
  narrowed down by timing.
- The order id used to rebuild the signature is read from **our** `payment_orders`
  row, not taken on trust from the client.

## Authorization

`verify_payment` looks the order up by `(razorpay_order_id, user_id)` — or
`(razorpay_subscription_id, user_id)`. A student cannot present someone else's
order id and have the entitlement land on their own account: the lookup returns
nothing, and the plan then comes from the signed order, not from the request.

## Idempotency and replay

- **Checkout:** `(user_id, idempotency_key)` returns the first order rather
  than creating a second, so a double tap or a retry after a timeout does not
  create two charges.
- **Webhooks:** `payment_webhook_events` keeps the provider's event id, so a
  redelivery (Razorpay retries) cannot extend an entitlement twice.
- **Verify:** granting revokes any live entitlement in the same transaction
  before inserting the new one, so two overlapping grants cannot both be
  active.

## Failure handling

A failed entitlement write used to log a warning and still answer
`success: true`. It now rolls back and raises: the student has paid, so the
truth has to reach the logs and the caller. The webhook grants the same
entitlement idempotently, which is the reconciliation path.

A provider outage raises `503 payment_provider_unavailable` rather than
returning an order that does not exist at Razorpay.

## Secrets

- `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are `SecretStr`, never
  logged, and excluded from `safe_summary()`.
- Razorpay's refusal bodies are logged only as a short description, never with
  the credentials used.
- Startup refuses a deployed environment holding the test-mode placeholders
  (`test_deployed_environments_refuse_test_mode_payment_credentials`), so
  production cannot quietly run on keys that cannot settle money.

## Still to verify against the provider

The order payload and the signature round-trip can only be proven against
Razorpay's own test mode (MW-042), including a deliberately tampered response
and a duplicate webhook. The automated tests substitute the gateway.
