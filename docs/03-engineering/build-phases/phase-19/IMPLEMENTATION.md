# Phase 19 implementation (payments)

## Shape

```
Plan screen → usePlanPurchase
  ├─ POST /v1/payments/checkout     → RazorpayGateway → api.razorpay.com/v1/orders
  ├─ razorpayCheckout.openCheckout  → Razorpay's hosted sheet
  └─ POST /v1/payments/verify       → compare_digest → entitlement
                                      (and POST /v1/payments/webhook, independently)
```

## Backend changes in this pass

| File | Change |
|---|---|
| `payments/razorpay.py` | Added `RazorpayGateway`, `GatewayOrder`, `RazorpayError`, `API_BASE`. Real order creation over HTTP Basic auth, inside `asyncio.to_thread` like the boto3 and google-auth callers. |
| `payments/service.py` | Signature bypass reduced to `app_env == "local"`; hardcoded catalogue removed; the order created at Razorpay; a failed entitlement write rolls back and raises; the monthly plan refused; five swallow-all handlers removed. |
| `payments/router.py` | `get_payment_gateway` resolves it from `app.state`; the local hardcoded catalogue removed. |
| `core/config.py` | Deployed environments refuse test-mode payment credentials. |
| `main.py` | `app.state.payment_gateway`. |

## Why the gateway is injected

The liveness provider and the object store are already resolved from
`app.state` so tests can substitute them. Payments now follow the same pattern.
Without it the suite either reaches `api.razorpay.com` — which it did, failing
with 401 on the placeholder keys — or the code branches on the environment
internally, which is how the original bypass got in.

## Idempotency

The browser generates one key per purchase attempt and sends it on checkout.
The server returns the existing order for a repeat, so a double tap, or a retry
after a dropped connection, cannot create two orders and therefore cannot
produce two charges.

`verify` is deliberately **not** auto-retried by the client: it grants the
entitlement, so a blind repeat would ask the server to grant again. If the
answer never arrives the screen re-reads `GET /v1/payments/subscription`.

## Frontend changes

| File | Purpose |
|---|---|
| `services/payments/PaymentService.ts` | The interface. Its docstring states that nothing here decides whether the student has paid. |
| `services/payments/HttpPaymentService.ts` | The implementation. |
| `services/payments/razorpayCheckout.ts` | Loads `checkout.razorpay.com/v1/checkout.js` once, opens the sheet, and distinguishes dismissal (`CheckoutDismissed`, not an error) from a script failure and a declined payment. |
| `hooks/usePlanPurchase.ts` | The three stages, the idempotency key, and the plan read back from the server. |
| `pages/Plan.tsx` | Rewritten: the buy button, the stages, the renewal line, cancel, and the error state. |
| `config/plans.ts`, `types/plan.ts` | `purchasable` marks the monthly plan as not sellable yet. |

The new plan is never shown optimistically: the screen waits for the server's
verify response and then re-reads the quota, because until the server says so
the student does not have it.

## The monthly plan

`PlanPeriod.MONTH` means a Razorpay **subscription**, which must be created
against a plan configured in their dashboard. That call is not written, so
`create_checkout` raises `422 plan_not_purchasable` and the screen says monthly
billing is not open yet. The alternative — opening Checkout against a locally
invented `subscription_id` — would charge the student for a subscription that
does not exist at the provider and therefore cannot be billed or cancelled.
MW-044 tracks it.
