# 13 · Payments, Plans and Entitlements Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Code traced: `config/plans.ts`, `types/plan.ts`, `lib/likeQuota.ts`, `state/AppProvider.tsx` (`choosePlan`, `likeQuota`), `state/social.ts` (`applyLike`), `pages/Plan.tsx`, `components/onboarding/PlanScreen.tsx`, `components/plan/PlanCard.tsx`, `components/discovery/LikesSheet.tsx`, `pages/Onboarding.tsx`.

## 1. Current monetisation implementation (CURRENT, VERIFIED)

| Element | Finding | Evidence |
|---|---|---|
| Plan models | `Free` ₹0 (7 likes/week); `Crush+` ₹29/week (25 likes/week, badge "Most flexible"); `Crush+ Monthly` ₹99/month (100 likes/"month" = 30 days rolling). Comment: "Frontend-only for now: no payment is taken." | `config/plans.ts` |
| Subscription state | **None.** Only `plan: PlanId \| null` in localStorage | `state/persistence.ts:49,164` |
| Quota state | `social.likeQuota {remaining, periodStart}` in localStorage; refreshed on read | `lib/likeQuota.ts`, `AppProvider.tsx:872-875` |
| Payment UI | Plan cards; the onboarding `PlanScreen` shows a demo confirmation; the Plan page shows "Payment will be connected in the full version." | `PlanScreen.tsx:10,55`; `Plan.tsx:77` |
| Payment service | **None** (no Razorpay SDK, no API) | `package.json`, grep |
| Fake payment behaviour | Choosing a paid plan succeeds immediately with no charge | `Plan.tsx:84`, `Onboarding.tsx:217` |
| Local entitlement state | `plan` + `likeQuota` in `campus_crush_state_v1` | probe 3 |
| Upgrade flow | Plan page → `choosePlan(id)`: sets the plan **and resets `remaining` to the plan's full allowance with a new `periodStart`** | `AppProvider.tsx:313-324` |
| **Can the frontend mark itself Crush+ without server verification?** | **Yes, in two ways**: (1) the Plan page switches plans for free; (2) editing localStorage (probe 3: page shows "Current plan" on Crush+ Monthly and 9999 likes). **Bonus exploit:** each plan switch refills likes, so toggling plans gives unlimited likes | VERIFIED |
| Downgrade / cancel / renewal / expiry | None; a plan never expires | VERIFIED |
| Receipts / invoices / GST | None | MISSING |

## 2. What a real Razorpay integration requires (TARGET)

Official facts (VERIFIED 2026-09-24):
- **Webhooks:** signed with `X-Razorpay-Signature`, an HMAC-SHA256 of the **raw request body** using the webhook secret. Validate before parsing the JSON body.
- **Checkout for orders:** the success handler returns `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature`. The server recomputes HMAC-SHA256(`order_id|payment_id`, key secret).
- **Subscriptions:** plans take `period` ∈ daily/weekly/monthly/yearly and an `interval` (daily needs ≥ 7). `subscription.charged` fires for each successful charge.

| Concern | Requirement |
|---|---|
| **Payment** | Razorpay Checkout on the client (script from Razorpay's domain; allow it in the CSP); no card or UPI data ever touches our servers |
| **Order** | For any one-off purchase: `POST /v1/payments/checkout` creates a Razorpay Order server-side (amount from **server** plan config), stores `Payment(status=created, providerOrderId)` |
| **Subscription** | For Crush+ weekly/monthly: create Razorpay Plans (weekly interval 1; monthly interval 1) once, via admin/IaC; per user, `POST /v1/payments/checkout` creates a Subscription (`plan_id`, `total_count` policy, customer notify) → `Subscription(status=created)`; the client opens Checkout with `subscription_id` |
| **Signature verification** | `POST /v1/payments/verify`: recompute the HMAC with the key secret over the documented fields (`order_id\|payment_id` for orders; the subscription form per Razorpay's subscription guide, PARTIALLY VERIFIED); constant-time compare; mark as "client-verified" only. **The authoritative grant comes from webhook state** (or a server fetch of the payment/subscription status) |
| **Webhook** | `POST /v1/payments/webhooks/razorpay`: read the raw body → verify the signature → dedupe by event id (`WebhookEvent`) → state machine update → outbox `entitlement:updated`. Events to handle (confirm the list): `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `payment.captured`, `payment.failed`, `refund.processed` |
| **Entitlement** | Derived: active subscription (current period) → Crush+ allowance; otherwise Free. Stored as `Entitlement(validFrom, validUntil, source)`; changes the `QuotaPeriod` allowance **for the current period** (the upgrade policy must be written down: e.g. on upgrade, `allowance = new plan allowance`, `used` unchanged; no free refills) |
| **Expiration** | At `currentPeriodEnd` without a successful charge → grace policy (e.g. 0–3 days) → Free |
| **Refund** | Admin-initiated via the Razorpay Refunds API; the webhook updates `Payment`; entitlement revoked or kept per policy; audit log |
| **Failed payment** | `payment.failed` / `subscription.pending` / `halted` → notify the user, show the retry path (Razorpay's retry behaviour for subscriptions; confirm), downgrade on `halted` |
| **Retry** | Client retries use an `Idempotency-Key`; the server reuses an open order/subscription for the same user+plan; webhook retries dedupe by event id |
| **Cancellation** | `POST /v1/me/subscription/cancel` → Razorpay cancel at cycle end → entitlement until period end |
| **Receipts / tax** | GST invoicing obligations for digital services in India: **UNKNOWN** (confirm with an accountant); Razorpay invoice features may help |
| **Recurring mandates** | Card/UPI Autopay recurring payments are subject to RBI e-mandate rules (pre-debit notification, amount caps, additional factor of authentication above limits); ₹29 and ₹99 are small, but **confirm the UX with Razorpay** (UNKNOWN) |
| **Testing** | Razorpay test mode keys in dev/staging; webhook testing via Razorpay's test tooling; contract tests with recorded signed payloads |

## 3. Payment flow (PROPOSED)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as API (payments module)
    participant RZ as Razorpay
    participant DB as PostgreSQL
    B->>API: POST /v1/payments/checkout {planId} + Idempotency-Key
    API->>DB: plan price from server config, reuse open subscription if any
    API->>RZ: create Subscription (plan_id)
    RZ-->>API: subscription_id
    API->>DB: Subscription(status=created)
    API-->>B: {subscriptionId, keyId}
    B->>RZ: Razorpay Checkout (user pays, mandate set up)
    RZ-->>B: {razorpay_payment_id, razorpay_subscription_id, razorpay_signature}
    B->>API: POST /v1/payments/verify {...}
    API->>API: HMAC check (key secret), constant-time
    API-->>B: {status: "pending_confirmation"}
    RZ->>API: POST /v1/payments/webhooks/razorpay (subscription.activated / charged)
    API->>API: verify X-Razorpay-Signature over the RAW body (webhook secret)
    API->>DB: WebhookEvent dedupe → Subscription/Payment update → Entitlement → QuotaPeriod allowance
    API-->>B: socket entitlement:updated (and U1 reflects it)
```

## 4. Quota and entitlement risks (see also [03](03_FEATURE_COVERAGE_MATRIX.md) §3)

| Risk | Evidence | Severity | TARGET |
|---|---|---|---|
| Self-granted Crush+ | probe 3; `Plan.tsx:84` | Critical | Server entitlements |
| Unlimited likes by switching plans | `AppProvider.tsx:313-324` | Critical | No refill on plan change |
| Quota edits | probe 3 | Critical | Server `QuotaPeriod` |
| Clock manipulation refills | `lib/likeQuota.ts:23-25` (client clock) | High | Server time |
| "Month" = 30 rolling days vs billing month | `lib/likeQuota.ts:9` | Low (product) | Align the period with the subscription cycle (decision) |
| No payment failure or expiry handling | — | High | State machine above |
