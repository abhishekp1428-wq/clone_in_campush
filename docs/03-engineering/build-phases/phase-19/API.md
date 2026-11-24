# Phase 19 API (payments)

All routes need a session (`CurrentUserDep`) except the webhook, which is
authenticated by Razorpay's signature over the raw body.

## `POST /v1/payments/checkout`

Creates what Checkout opens against. For a one-off period the order is created
**at Razorpay** first; a payment against an id Razorpay never issued cannot be
captured.

Body: `{ "planId": "crush_plus_weekly", "idempotencyKey": "<uuid>" }`

Response `200`:

```json
{
  "keyId": "rzp_live_...",
  "orderId": "order_Nk8s...",
  "subscriptionId": null,
  "amount": 2900,
  "currency": "INR",
  "planId": "crush_plus_weekly",
  "name": "Crush+"
}
```

`keyId` is the publishable key. The secret never leaves the server.

| Status | Code | When |
|---|---|---|
| 401 | `unauthorized` | No session |
| 422 | `invalid_plan` | Unknown, inactive or free plan |
| 422 | `plan_not_purchasable` | A recurring plan while MW-044 is open |
| 503 | `payment_provider_unavailable` | Razorpay unreachable or refusing |

Repeating the same `idempotencyKey` returns the first order, not a second one.

## `POST /v1/payments/verify`

Body: `{ "paymentId", "signature", "orderId" | "subscriptionId" }`

Verifies the signature against the order **this server** created, then grants
the entitlement in one transaction (revoking any live one first).

Response `200`: `{ "success": true, "planId", "status", "validUntil" }`

| Status | Code | When |
|---|---|---|
| 400 | `invalid_signature` | The signature does not match |
| 400 | `missing_identifier` | Neither order nor subscription given |
| 401 | `unauthorized` | No session |

Nothing in the request decides whether the payment is real.

## `POST /v1/payments/webhook`

Razorpay's server-to-server notice. Verified against the raw body with
`RAZORPAY_WEBHOOK_SECRET`; a redelivery is ignored by event id
(`payment_webhook_events`). This is the path that still grants the entitlement
when the student closes the tab mid-payment.

Must not be cached, and the `X-Razorpay-Signature` header must reach the
origin.

## `GET /v1/payments/subscription`

`{ "active", "planId", "planName", "status", "validUntil", "cancelAtPeriodEnd" }`

## `POST /v1/payments/subscription/cancel`

Stops renewal; the plan stays until the period ends.

## Consumers

`frontend/src/services/payments/HttpPaymentService.ts`, driven by
`hooks/usePlanPurchase.ts` from `pages/Plan.tsx`. Checkout itself is opened by
`services/payments/razorpayCheckout.ts`.
