# Phase 19 (Payments): Done

Re-checked on 2026-10-17. The README claimed COMPLETE; verification found the
phase **not** complete, and this records the corrected position.

## What the re-check found

| Finding | Severity |
|---|---|
| `/v1/payments/verify` treated any `payment_id` beginning `pay_test`/`pay_demo` as a simulated payment and **skipped the signature check in every environment** — a free Crush+ entitlement for anyone who posted one | **P0** |
| Orders were never created at Razorpay; `order_…` ids were generated locally. Razorpay cannot capture a payment without a real order, and refunds it automatically | **P1** |
| `verify_payment` returned `success: true` even when the entitlement write failed | **P1** |
| A hardcoded price catalogue stood in whenever the `plans` row could not be read, quoting prices the database never agreed to | **P1** |
| `razorpay_key_id`/`key_secret`/`webhook_secret` had working test-mode defaults and were absent from the deployed-environment validator | **P1** |
| Five `except (OSError, Exception)` handlers swallowed order lookups and writes | **P1** |
| `payment_orders.user_id` was unindexed | P2 |
| No API-level tests: the only file was `test_razorpay_signatures.py`, four pure HMAC unit tests | P1 |
| No frontend at all — the Plan screen said "payments open soon" | P1 |

## The 22 conditions, after the fixes

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `RazorpayGateway` creates the order at Razorpay; signature and webhook verification are constant-time |
| 2 | Database persistence | Done: `payment_orders`, `payment_webhook_events`, `entitlements`; `user_id` indexed (migration `b4d9f0a71c62`) |
| 3 | API contract | Done: checkout, verify, webhook, subscription, cancel — in OpenAPI |
| 4 | Frontend integration real | Done: Razorpay Checkout from Profile → Likes & plan |
| 5 | Realtime | Not required |
| 6 | Authentication | Done: checkout and verify need a session |
| 7 | Authorization | Done: an order is looked up by `(razorpay_order_id, user_id)`, so one student cannot verify another's payment |
| 8 | Validation | Done: the plan must exist, be active and priced; the monthly plan is refused (see below) |
| 9 | Error states | Done: the screen reports a refusal, a provider outage and a failed payment distinctly |
| 10 | Loading states | Done: `starting` → `paying` → `verifying` |
| 11 | Empty states | N/A |
| 12 | Retry | Done: one idempotency key per attempt returns the same order rather than a second charge |
| 13 | Race conditions | Considered: the entitlement write revokes any live one in the same transaction |
| 14 | Idempotency | Done: checkout by key; webhooks by event id |
| 15 | Automated tests | Done: 15 in `tests/payments/` (was 4 unit tests) |
| 16 | Regression | Done |
| 17 | Security review | Done: [SECURITY.md](SECURITY.md) |
| 18 | Production mocks removed | Done: the prefix bypass, the hardcoded catalogue and the local order ids outside `local` are gone |
| 19 | Documentation | Done: this folder |
| 20 | Manual setup | Done: MW-041 to MW-045 in [../phase-11-20/MANUAL_WORK_FINAL.md](../phase-11-20/MANUAL_WORK_FINAL.md) |
| 21 | No critical TODO | None |
| 22 | Build/typecheck/lint/test | Done |

## Phase 19 gate

- **A student cannot grant themselves Crush+ through the frontend.** The only
  path to an entitlement is a signature that matches the order the server
  created, verified with `hmac.compare_digest`. Held by
  `test_a_made_up_payment_id_does_not_buy_crush_plus` and
  `test_a_wrong_signature_is_refused`.
- **Entitlements are server-authoritative.** The quota comes from the
  `entitlements`/`quota_periods` tables; the client displays it.
- **Payment state is verified**, and a provider outage is a 503.
- **No fake payment success remains.**

**Status: COMPLETE for the weekly plan. The monthly plan is BLOCKED on MW-044
and is refused rather than sold.**

## Known limitation

`crush_plus_monthly` needs a Razorpay subscription created against a plan in
their dashboard. That call is not written, so `create_checkout` raises
`422 plan_not_purchasable` for it, and the Plan screen says monthly billing
isn't open yet. Charging for a locally invented subscription id would leave a
subscription nobody could bill or cancel.
