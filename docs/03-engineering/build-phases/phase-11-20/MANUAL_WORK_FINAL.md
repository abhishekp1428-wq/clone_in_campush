# Phases 11–20: final manual work

This continues the Phase 1–10 register
([PHASE_1_10_MANUAL_WORK_FINAL.md](../phase-1-10/PHASE_1_10_MANUAL_WORK_FINAL.md),
MW-001 to MW-034) and the Phase 11–20 register
([MANUAL_WORK_REQUIRED.md](MANUAL_WORK_REQUIRED.md), MW-035 to MW-040). It adds
the items the Phase 16–20 verification pass of 2026-10-17 produced, and records
which earlier items it closed.

**No secret values appear here.** "secret: yes" means the value belongs in AWS
Secrets Manager (or the CI secret store), never in Git.

Nothing here is needed for local development or CI: Docker Compose provides
PostgreSQL, Valkey, Mailpit and RustFS, the local liveness and moderation
stand-ins are refused by configuration anywhere else, and payments run without
a Razorpay account in `APP_ENV=local`.

## Status changes to earlier items

| ID | Was | Now | Why |
|---|---|---|---|
| MW-034 | OPEN — Confessions was a per-device preview | **CLOSED** | The wall is served from the college-scoped API and the device keeps none of it. Reporting a confession also works now (the column could not physically hold `'confession'` before; migration `b4d9f0a71c62`) |
| MW-031 | OPEN — plan grants by CLI | **SUPERSEDED by MW-046** | Grants and revocations are done in the operator console, with a reason, against an audited account |

## New items

| ID | Phase | Service / provider | Blocks | Secret? | Status |
|---|---|---|---|---|---|
| MW-041 | 19 | Razorpay: account, KYC and live keys | Any real payment | yes | OPEN |
| MW-042 | 19 | Razorpay: test-mode end-to-end check | Payments in staging | yes (test keys) | OPEN |
| MW-043 | 19 | Razorpay: webhook endpoint and secret | Entitlements surviving a closed browser | yes | OPEN |
| MW-044 | 19 | Razorpay: subscription plans for the monthly plan | The ₹99/month plan | no | OPEN |
| MW-045 | 19 | CloudFront CSP: Razorpay Checkout | Payments with the CSP enforced | no | OPEN |
| MW-046 | 20 | Operator accounts and authenticator enrolment | The operator console | yes (TOTP secrets) | OPEN |
| MW-047 | 20 | Admin console exposure and access control | Production launch | no | OPEN |
| MW-048 | 1 | Restore branch protection on the CI workflow | Production launch | no | OPEN |

---

### MW-041: Razorpay — account, KYC and live keys

*Phase 19 · production · secret: yes · blocks: any real payment · OPEN*

- **Why:** Crush+ is charged in INR through Razorpay. The server creates an
  order at Razorpay before Checkout opens and verifies the signature
  afterwards; both need the account's real key pair. Startup now **refuses** a
  staging or production environment that still holds the test-mode
  placeholders, so this is a hard launch blocker rather than a silent default.
- **Where:** <https://dashboard.razorpay.com> → Sign up as a business →
  complete KYC (PAN, bank account, business proof) → Settings → API keys →
  Generate live keys. Razorpay issues live keys only after KYC is approved;
  allow several working days.
- **Value / configuration:** Put in AWS Secrets Manager and inject as:
  - `RAZORPAY_KEY_ID` — the live key id (begins `rzp_live_`)
  - `RAZORPAY_KEY_SECRET` — the live key secret
  Both are read by `app/core/config.py`.
- **Done when:** The API starts in staging/production without a configuration
  error about `RAZORPAY_KEY_ID`.
- **Verify:** `POST /v1/payments/checkout` as a signed-in student returns an
  `orderId` beginning `order_`, and that id appears in the Razorpay dashboard
  under Transactions → Orders. If it does not, nothing was created at Razorpay
  and no payment against it could ever be captured.

### MW-042: Razorpay — test-mode end-to-end check

*Phase 19 · staging · secret: yes (test keys) · blocks: payments in staging · OPEN*

- **Why:** The automated tests stand Razorpay's order endpoint in
  (`tests/payments/test_verify_payment.py::FakeGateway`), so the one thing they
  cannot prove is that the real API accepts our order payload and that the
  signature we compute matches the one Checkout returns. That has to be done
  once against Razorpay's test mode.
- **Where:** Razorpay dashboard → test mode → Settings → API keys → generate
  **test** keys. Put them in the staging secret.
- **Value / configuration:** `RAZORPAY_KEY_ID` (`rzp_test_…`),
  `RAZORPAY_KEY_SECRET`. Note that startup refuses `rzp_test_` in staging and
  production, so run this check against a `development` environment, or
  temporarily relax that one check knowingly.
- **Done when:** A test card completes a payment and the student's quota rises
  from 7 to 25.
- **Verify:** Use Razorpay's test card `4111 1111 1111 1111`, any future
  expiry, any CVV. Then `GET /v1/me/like-quota` shows
  `planId: crush_plus_weekly`, `allowance: 25`, and
  `GET /v1/payments/subscription` shows `active: true`. Also confirm a
  **tampered** response is refused: replay the verify call with a changed
  `signature` and expect `400 invalid_signature` and no change to the quota.

### MW-043: Razorpay — webhook endpoint and secret

*Phase 19 · staging, production · secret: yes · blocks: entitlements surviving a closed browser · OPEN*

- **Why:** The browser's verify call is the fast path. If the student closes
  the tab between paying and that call, only the webhook tells the server the
  money arrived. Without it those students pay and get nothing.
- **Where:** Razorpay dashboard → Settings → Webhooks → Add new webhook.
  - URL: `https://<app-domain>/v1/payments/webhook`
  - Events: `payment.captured`, `payment.failed`, `subscription.charged`,
    `subscription.cancelled`, `refund.processed`
  - Set a secret, and store it as `RAZORPAY_WEBHOOK_SECRET`.
- **Value / configuration:** `RAZORPAY_WEBHOOK_SECRET` in Secrets Manager.
  Startup refuses a placeholder here too.
- **Done when:** The dashboard shows deliveries with a 2xx response.
- **Verify:** Use the dashboard's "Send test webhook". The API answers 200 and
  logs the event. Send the **same** test webhook twice and confirm the student
  gains only one period: a duplicate must not extend the entitlement
  (`payment_webhook_events` keeps the event id). Then send one with a wrong
  signature and expect it to be refused.
- **Note:** The webhook path must not sit behind any CDN caching, and
  CloudFront must forward the `X-Razorpay-Signature` header — the signature is
  checked against the **raw** body.

### MW-044: Razorpay — subscription plans for the monthly plan

*Phase 19 · staging, production · secret: no · blocks: the ₹99/month plan · OPEN*

- **Why:** The weekly plan is a one-off order per period, which the server
  creates. The monthly plan is a recurring Razorpay **subscription**, and a
  subscription has to be created against a plan that exists in the dashboard.
  The server does not create that plan.
- **Where:** Razorpay dashboard → Subscriptions → Plans → Create plan:
  - ₹99, billing period monthly, interval 1
  - Note the plan id (`plan_…`)
- **Value / configuration:** The Razorpay plan id. **This is the one piece of
  Phase 19 that is still incomplete in code**: `create_checkout` generates a
  subscription id locally for the monthly plan rather than creating one at
  Razorpay, exactly as the weekly order used to. Treat the monthly plan as
  **not sellable** until that is wired to the Subscriptions API with this plan
  id. The weekly plan is complete.
- **Done when:** The plan exists and the id is recorded for that work.
- **Verify:** Until then, keep `crush_plus_monthly` inactive in the `plans`
  table (`is_active = false`) so checkout refuses it with
  `422 invalid_plan` rather than taking money it cannot bill.

### MW-045: CloudFront CSP — Razorpay Checkout

*Phase 19 · staging, production · secret: no · blocks: payments with the CSP enforced · OPEN*

- **Why:** Checkout is Razorpay's own script and iframe. With the CSP from
  MW-016 enforced, both are blocked unless allowed.
- **Where:** CloudFront → Policies → Response headers → the policy from
  MW-016. Add:
  - `script-src`: `https://checkout.razorpay.com`
  - `frame-src`: `https://api.razorpay.com https://checkout.razorpay.com`
  - `connect-src`: `https://api.razorpay.com https://lumberjack.razorpay.com`
  - `img-src`: `https://cdn.razorpay.com`
- **Done when:** Opening Crush+ shows Razorpay's sheet with no CSP violation.
- **Verify:** Browser console shows no CSP errors on Profile → Likes & plan →
  Get Crush+.

### MW-046: Operator accounts and authenticator enrolment

*Phase 20 · staging, production · secret: yes (TOTP secrets) · blocks: the operator console · OPEN*

- **Why:** The console can suspend a student, read content held on a case and
  grant a paid plan. Sign-in needs the account's own TOTP code, verified
  against its enrolled secret. **Before this pass any six digits were
  accepted**, so creating these accounts was not safe; it is now.
- **Where:** Run the CLI as a one-off ECS task with the API's task definition
  and database secret, once per person:
  ```
  python -m app.cli admin create --email <person>@<domain> --role moderator
  ```
  Roles: `support` (read users and cases, grant/revoke plans), `moderator`
  (plus decide cases and remove content), `admin` (plus audit trail).
  Give each person the least they need.
- **Value / configuration:** The command prints the TOTP secret and an
  `otpauth://` URI **once**. The person scans it into an authenticator app
  (Google Authenticator, 1Password, Aegis). It is not recoverable: a lost
  secret means `admin revoke` and a new account.
- **Done when:** Each operator can sign in at `/admin` with their code.
- **Verify:** Sign in once per account. Then confirm least privilege: a
  `support` account tries to decide a case and is refused with
  `403 insufficient_permissions`. Confirm the trail: after any action,
  `python -m app.cli` … or the console's Audit trail shows the action against
  that operator.
- **Also:** Capture the secrets in a shared password manager entry per person
  if the organisation requires recovery, and write down who may create
  operator accounts.

### MW-047: Admin console exposure and access control

*Phase 20 · staging, production · secret: no · blocks: production launch · OPEN*

- **Why:** `/admin` is part of the same SPA bundle and is reachable on the
  public domain. The API behind it is properly gated (its own httpOnly cookie,
  a 30-minute idle timeout, role checks, and now real TOTP), so the console
  shows nothing without a credential — but there is no reason to expose the
  sign-in form to the internet at large.
- **Where:** Choose one:
  1. **CloudFront function / WAF rule** on the `/admin*` path: allow only the
     office or VPN IP ranges. Simplest, and keeps one distribution.
  2. **A separate distribution** on `admin.<domain>` with its own WAF web ACL.
  3. Leave it public and rely on the credential. Acceptable, but then add a
     WAF rate-based rule on `/v1/admin/auth/login` (for example 20 requests
     per 5 minutes per IP) so the TOTP space cannot be hammered.
- **Value / configuration:** The rule or distribution, plus the rate-based
  rule in every case.
- **Done when:** `/admin` is reachable only as intended, and brute force is
  throttled.
- **Verify:** From an allowed network, the sign-in form loads; from elsewhere
  it does not (options 1–2). In all cases, repeated bad codes start returning
  429. Confirm a student's own session still gets 401 on `/v1/admin/*`
  (covered by `tests/admin/test_admin_login.py`).
- **Note:** `/v1/admin/auth/login` records every refusal as
  `admin.login_refused` in the audit trail; consider a CloudWatch alarm on a
  burst of them.

### MW-048: Restore branch protection on the CI workflow

*Phase 1 · repository · secret: no · blocks: production launch · OPEN*

- **Why:** `.github/workflows/ci.yml` had been **deleted** from the working
  tree. It is the only thing that runs the checks each phase gate depends on
  (ruff, ruff format, mypy over `app tests scripts migrations`, pytest, the
  OpenAPI contract check, the frontend's lint/typecheck/test/build, and
  Playwright). With it gone, eight failing backend tests, nine unformatted
  files and a model/migration mismatch all reached `main` unnoticed. The file
  has been restored in this pass.
- **Where:** GitHub → the repository → Settings → Branches → add a protection
  rule for `main`: require the `backend`, `frontend` and `e2e` status checks
  to pass before merging, and do not allow bypassing.
- **Value / configuration:** The branch protection rule.
- **Done when:** A pull request cannot merge while CI is red.
- **Verify:** Open a throwaway PR that breaks a test and confirm merging is
  blocked. Also confirm the workflow file cannot be deleted without review —
  it is covered by the same rule.
