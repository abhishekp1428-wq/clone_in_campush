# Phase 19 manual setup (payments)

Full entries, with verification steps, are in
[../phase-11-20/MANUAL_WORK_FINAL.md](../phase-11-20/MANUAL_WORK_FINAL.md).

| ID | Task | Blocks |
|---|---|---|
| MW-041 | Razorpay account, KYC, **live** keys | Any real payment |
| MW-042 | Test-mode end-to-end check (incl. a tampered response and a duplicate webhook) | Payments in staging |
| MW-043 | Webhook endpoint + `RAZORPAY_WEBHOOK_SECRET` | Entitlements surviving a closed browser |
| MW-044 | Subscription plan for the monthly plan | The monthly plan (refused until done) |
| MW-045 | CloudFront CSP entries for Checkout | Payments with the CSP enforced |

## Environment variables

| Name | Secret | Notes |
|---|---|---|
| `RAZORPAY_KEY_ID` | no | `rzp_live_...`. Startup refuses `rzp_test...` in staging and production |
| `RAZORPAY_KEY_SECRET` | **yes** | Secrets Manager |
| `RAZORPAY_WEBHOOK_SECRET` | **yes** | Secrets Manager; must match the dashboard webhook |

Local development needs none of these: `APP_ENV=local` keeps the placeholders
and skips the signature, because no Razorpay account is involved.

## Order of work

1. MW-041 — KYC takes working days, so start it first.
2. MW-042 in a `development` environment with test keys.
3. MW-043, then send the same test webhook twice and confirm the student gains
   one period only.
4. MW-045 before enforcing the CSP, or Checkout will be blocked.
5. MW-044 only when the monthly plan is actually wanted.
