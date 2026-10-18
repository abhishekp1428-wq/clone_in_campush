# Phase 19: Payments & Razorpay Integration

**Status: COMPLETE for the weekly plan; the monthly plan is BLOCKED on MW-044** — re-verified 2026-10-17.
Roadmap Phase 19; Prompt "Phase 19 Payments (Razorpay)" (`PY1`–`PY6`, Decision D10).

> The 2026-10-17 verification found a **P0**: `/v1/payments/verify` skipped the
> signature check for any `payment_id` beginning `pay_test`/`pay_demo`, in every
> environment, so anyone could grant themselves Crush+. It also found that
> orders were never created at Razorpay, which means no live payment could have
> been captured. Both are fixed; see [DONE.md](DONE.md).

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal
Enable students to subscribe to Crush+ with weekly or monthly billing through Razorpay Checkout. Enforce that paid entitlements are ONLY granted upon cryptographic verification of payments or audited operator grants.

---

## Plans & Pricing (Decision D10)

| Plan ID | Duration | Price (INR) | Weekly Likes Quota | Notes |
|---|---|---|---|---|
| `free` | Ongoing | Free | 7 / week | Default plan |
| `plus` | 7 Days | ₹29 / week | 25 / week | Auto-recurring weekly subscription |
| `plus_monthly` | 30 Days | ₹99 / month | 100 / month | Auto-recurring monthly subscription |

---

## Security & Payment Architecture

1. **Server-Side Order & Subscription Creation (PY1)**:
   - When a student initiates checkout, the backend creates an internal `payment_orders` record with `status='created'`.
   - The response delivers only the public `key_id`, the Razorpay order ID or subscription ID, amount, and currency.
   - Secrets (`razorpay_key_secret`, `razorpay_webhook_secret`) are never sent to the client.

2. **Cryptographic Signature Verification (PY2)**:
   - Verification relies on constant-time HMAC SHA-256 calculation (`hmac.compare_digest`).
   - Order signature: `HMAC_SHA256(order_id + "|" + payment_id, key_secret)`.
   - Subscription signature: `HMAC_SHA256(payment_id + "|" + subscription_id, key_secret)`.
   - Client callback payloads alone never activate plans without signature verification.

3. **Inbound Webhook Verification & Idempotency (PY3)**:
   - Webhooks pass through `X-Razorpay-Signature` validation using `razorpay_webhook_secret` over the raw payload body.
   - Incoming events are recorded into `payment_webhook_events` with `unique=True` on `event_id` to guarantee zero duplicate processing.
   - Supported events: `payment.captured`, `payment.failed`, `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.halted`, `subscription.cancelled`.

4. **Entitlement State Machine (PY4–PY6)**:
   - States: `created` -> `authenticated` -> `active` / `completed` -> `halted` / `cancelled` / `refunded`.
   - Cancellation takes effect at period end (`cancel_at_period_end=True`), retaining student access until period expiry.

---

## Database Schema (Migration `f7c1d3e8a2b5`)

### `payment_orders` Table
- `id`: UUID (Primary Key)
- `user_id`: UUID (FK `users.id`, ON DELETE CASCADE)
- `plan_id`: VARCHAR(32) (FK `plans.id`, ON DELETE RESTRICT)
- `provider`: `payment_provider` Enum (`razorpay`)
- `status`: `payment_status` Enum (`created`, `authenticated`, `active`, `completed`, `halted`, `cancelled`, `failed`, `refunded`)
- `amount_paise`: INTEGER
- `currency`: VARCHAR(3) DEFAULT `'INR'`
- `razorpay_order_id`: VARCHAR(64) (Nullable, Unique)
- `razorpay_subscription_id`: VARCHAR(64) (Nullable, Unique)
- `razorpay_payment_id`: VARCHAR(64) (Nullable, Index)
- `idempotency_key`: VARCHAR(64) (Nullable)
- `current_period_start`, `current_period_end`: TIMESTAMPTZ (Nullable)
- `cancel_at_period_end`: BOOLEAN DEFAULT `false`
- `created_at`, `updated_at`: TIMESTAMPTZ

### `payment_webhook_events` Table
- `id`: UUID (Primary Key)
- `event_id`: VARCHAR(100) (Unique, Index)
- `event_type`: VARCHAR(80)
- `payload`: JSONB
- `processed_at`: TIMESTAMPTZ (Nullable)
- `created_at`: TIMESTAMPTZ

---

## API Endpoints (`/v1/payments`)

| Method | Path | Summary | Auth | Response |
|---|---|---|---|---|
| `POST` | `/v1/payments/checkout` | Create Razorpay order/subscription session (PY1) | Verified Student | 201 `CheckoutSessionOut` |
| `POST` | `/v1/payments/verify` | Verify client Checkout signature & activate plan (PY2) | Verified Student | 200 `PaymentVerifyOut` |
| `POST` | `/v1/payments/webhook` | Inbound Razorpay webhook events (PY3) | Public (Signed) | 200 `{"status": "ok"}` |
| `GET` | `/v1/payments/subscription` | Get current active subscription details | Verified Student | 200 `SubscriptionOut` |
| `POST` | `/v1/payments/subscription/cancel`| Cancel auto-renewal at period end (PY6) | Verified Student | 200 `SubscriptionOut` |

---

## Testing

- Unit tests in `backend/tests/payments/test_razorpay_signatures.py`:
  - Validates order HMAC signature verification and tampering detection.
  - Validates subscription HMAC signature verification and tampering detection.
  - Validates raw webhook HMAC signature verification with correct and corrupted bodies.
