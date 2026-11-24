# Phase 19 testing (payments)

## Before

`tests/payments/` held one file, `test_razorpay_signatures.py`: four unit tests
over the HMAC helpers. Nothing exercised an endpoint, an entitlement, a webhook
or an authorization boundary — which is why the signature bypass survived.

## Now — `tests/payments/` (15 tests)

### `test_razorpay_signatures.py` (4)

The HMAC helpers for orders, subscriptions and webhooks, valid and tampered.

### `test_verify_payment.py` (11)

| Test | What it holds |
|---|---|
| `test_a_made_up_payment_id_does_not_buy_crush_plus[pay_test_free_plus]` | The P0: a `pay_test...` id buys nothing |
| `...[pay_demo_anything]` | Same for `pay_demo...` |
| `test_a_wrong_signature_is_refused` | A signature for a different payment is refused, and no entitlement appears |
| `test_a_signed_payment_grants_the_plan_on_the_order` | A correct signature grants the plan **the order was created for**, and the quota becomes 25 |
| `test_an_unknown_plan_cannot_be_checked_out` | `422 invalid_plan` |
| `test_checkout_needs_a_session` | `401` |
| `test_the_order_is_created_at_razorpay_before_checkout_opens` | The gateway is called with the plan's own price, and the id handed to Checkout is Razorpay's |
| `test_checkout_fails_loudly_when_razorpay_refuses` | `503`, not a fabricated order |
| `test_the_monthly_plan_is_refused_until_it_can_be_billed` | `422 plan_not_purchasable`, and nothing created at Razorpay |

Each entitlement assertion counts rows in `entitlements` before and after, so a
"refused" result that still granted something would fail.

### The gateway in tests

`FakeGateway` stands in for Razorpay's order endpoint and records the calls, so
the suite never reaches the network and cannot depend on test-mode credentials.
It is injected through `app.state.payment_gateway`, the same way the liveness
provider and object store are.

## Also added

`tests/foundation/test_config.py::test_deployed_environments_refuse_test_mode_payment_credentials`
— staging and production refuse `rzp_test...` key ids and placeholder secrets,
while local keeps working on them.

## Commands

```powershell
cd backend; .venv\Scripts\python -m pytest tests/payments -q
```

## Not covered by automated tests

- The real Razorpay API: the order payload it accepts, and that the signature
  Checkout returns matches the one we compute. **MW-042**, against test mode,
  including a tampered response and a duplicate webhook.
- Razorpay's hosted Checkout sheet itself (a third-party iframe).
- The monthly subscription flow, which does not exist yet (MW-044).
