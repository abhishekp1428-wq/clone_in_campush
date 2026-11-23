# Manual steps — start here

Everything that needs a human in a console, in the order to do it. Nothing here
can be done from code: each item is an account, a cloud resource, a provider
dashboard, a DNS record, a secret or a policy decision.

**Campus Crush runs on one Oracle Cloud instance.** Caddy, the web app, the API,
PostgreSQL and Valkey share one box and one domain; AWS is used only for email
(SES), the liveness check and photo moderation (Rekognition), and photos (S3).
[DEPLOY_ORACLE.md](../04-operations/DEPLOY_ORACLE.md) is the runbook, with exact values and how
to check each step. This page is the checklist around it.

The MW-xxx registers linked below were written for an earlier all-AWS plan
(ECS, RDS, ElastiCache, CloudFront). Where an item is about that estate, the
Oracle runbook replaces it; the items that still apply are named here.

**Secrets never appear in these documents.** They go into `deploy/.env` on the
server, which is gitignored, and nowhere else.

---

## 0. Nothing is needed to run it locally

Local development and CI need **no** cloud account. Docker Compose provides
PostgreSQL, Valkey and RustFS (S3), email goes to a local outbox folder, the liveness and
photo-moderation stand-ins are refused by configuration anywhere else, and
payments are simulated when `APP_ENV=local`.

See [phase-11-20/HOW_TO_VERIFY_LOCALLY.md](../03-engineering/build-phases/phase-11-20/HOW_TO_VERIFY_LOCALLY.md).

## 1. Start these first — they have waiting time

| Do now | Why it cannot wait |
|---|---|
| **Razorpay account activation** (KYC) for live keys | Takes working days. Until then the site runs on `APP_ENV=staging` with test keys, where nothing is charged. Production refuses anything but a live key |
| ~~**Amazon SES production access** in `ap-south-1`~~ **done 13 Nov 2026** | A new SES account only sends to addresses you verified by hand, so students would never get their sign-in codes |
| **Email from the domain** | SES needs three DKIM records and a DMARC record on `campuscrush.cc`, added at GoDaddy, before it signs mail from it (runbook step 7c) |
| **The domain's DNS** (`campuscrush.cc` at GoDaddy) | Caddy's certificates, the CORS origin, the S3 bucket's CORS rule and the Android app all name it (runbook step 5) |

## 2. The deployment, in order

Each step is a section of [DEPLOY_ORACLE.md](../04-operations/DEPLOY_ORACLE.md).

1. **Steps 1–6:** Oracle account, Pay As You Go, the instance, ports 80/443,
   a reserved IP with `campuscrush.cc` pointed at it, Docker.
2. **Step 7:** the AWS IAM user, the liveness role, and SES.
3. **Step 8:** the S3 photo bucket, with its CORS rule and lifecycle.
4. **Step 9:** Razorpay in Test mode, keys and webhook.
5. **Steps 10–12:** configure `deploy/.env` (`APP_ENV=staging` for now), boot,
   and verify, including a successful and a failed test payment.
6. **Step 13:** backups, and one restore you've actually run.
7. **Step 15:** the Android signing key, the release APK, and publishing it.
8. **Step 9c, when Razorpay activates the account:** live keys, the live
   webhook, `APP_ENV=production`.

## 3. Payments

| ID | Task |
|---|---|
| **MW-041** | Live keys → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, once Razorpay activates the account (step 9c) |
| **MW-042** | Prove it end to end in **test** mode on the deployed site, in a browser and in the Android app (step 12) |
| **MW-043** | Webhook at `https://<SITE_DOMAIN>/v1/payments/webhook` → `RAZORPAY_WEBHOOK_SECRET`, in Test mode and again in Live mode. **Without it, a student whose phone drops signal mid-payment pays and is not credited** |
| **MW-044** | A ₹99/month subscription plan — only if you want monthly billing. Until it exists the API refuses that plan rather than selling it |

## 4. The operator console (new in this pass)

| ID | Task |
|---|---|
| **MW-046** | Create an account per person and enrol their authenticator app. The CLI prints the secret **once** |
| **MW-047** | Run `deploy/admin-gate.sh` on the server once: it puts a password prompt in front of `/admin` and shows you the password. Until you do, the console is shut |
| **MW-035** | Name who may act, and write down what earns a warning, a suspension or a ban |

Until MW-046 is done nobody can work the report queue, so this blocks taking
real users.

## 5. Before production

| ID | Task |
|---|---|
| **MW-048** | Branch protection requiring CI to pass. **Do this one early** — CI had been deleted, which is how eight failing tests reached `main` |
| **MW-016 / MW-025 / MW-045** | Whether to add a Content-Security-Policy. The Caddyfile sets none on purpose and says why: it must allow the liveness camera, Google sign-in, the photo bucket and Razorpay, and a wrong one breaks sign-up only on real phones |
| **MW-019 / MW-020** | The liveness confidence threshold, and the consent notice (needs counsel) |
| **MW-024 / MW-028** | Photo moderation policy, and the report-review cadence |
| **MW-036** | Watch for `outbox_event_failed` in the API's logs (`docker compose -f docker-compose.prod.yml logs api`) — a stuck outbox means students stop hearing about matches and messages |

## 6. Product decisions still open

These are yours, not engineering's. All eleven were taken as defaults and are
recorded in [phase-11-20/DECISIONS.md](../03-engineering/build-phases/phase-11-20/DECISIONS.md).

The ones that change behaviour students notice: **MW-029** ("Show me" and
identities), **MW-033** (the intent filter), **D7/D8** (confession anonymity
and the 3-report auto-hide), **D9** (what email may ever mention), **D10**
(refunds and downgrades).

## 7. Optional

**MW-013** Google sign-in (email codes work without it) · **MW-017** adding
more colleges · **MW-026/027** a separate photo worker and a photo CDN.

---

## How to tell it worked

Every entry has a "Verify" line with a command or an observation. The three
worth singling out, because each one silently does nothing if misconfigured:

| Check | Command or observation |
|---|---|
| Razorpay orders are real | `POST /v1/payments/checkout` returns an `orderId`, and **that id appears in the Razorpay dashboard** under Orders. If it does not, no payment against it can ever be captured |
| Webhooks are idempotent | Send the dashboard's test webhook **twice**; the student gains one period, not two |
| The console enforces roles | A `support` account trying to decide a case gets `403 insufficient_permissions` |
