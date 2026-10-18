# Manual steps — start here

Everything that needs a human in a console, in the order to do it. Nothing here
can be done from code: each item is an account, a cloud resource, a provider
dashboard, a DNS record, a secret or a policy decision.

Written for whoever is setting up the infrastructure, assuming no prior AWS
knowledge. Each item links to its full entry, which carries the exact values
and how to verify it worked.

**Secrets never appear in these documents.** "secret: yes" means the value goes
into AWS Secrets Manager, never into Git.

| Register | Items | Covers |
|---|---|---|
| [phase-1-10/PHASE_1_10_MANUAL_WORK_FINAL.md](phase-1-10/PHASE_1_10_MANUAL_WORK_FINAL.md) | MW-001 … MW-034 | The AWS estate, email, liveness, photos, policy |
| [phase-11-20/MANUAL_WORK_REQUIRED.md](phase-11-20/MANUAL_WORK_REQUIRED.md) | MW-035 … MW-040 | Moderation operations, WebSockets, the outbox |
| [phase-11-20/MANUAL_WORK_FINAL.md](phase-11-20/MANUAL_WORK_FINAL.md) | MW-041 … MW-048 | Payments, the operator console, CI protection |

---

## 0. Nothing is needed to run it locally

Local development and CI need **no** cloud account. Docker Compose provides
PostgreSQL, Valkey, Mailpit (email) and RustFS (S3), the liveness and
photo-moderation stand-ins are refused by configuration anywhere else, and
payments run without a Razorpay account when `APP_ENV=local`.

See [phase-11-20/HOW_TO_VERIFY_LOCALLY.md](phase-11-20/HOW_TO_VERIFY_LOCALLY.md).

## 1. Start these first — they have waiting time

| Do now | Why it cannot wait |
|---|---|
| **MW-041** Razorpay: sign up, complete KYC, get **live** keys | KYC approval takes working days. Nothing can be charged until it is done, and the API **refuses to start** in staging or production on the test-mode placeholders |
| **MW-009** Domain, Route 53 hosted zone, ACM certificates | Everything else attaches to the domain. ACM validation needs DNS |
| **MW-011** Amazon SES: request production access | A new SES account is sandboxed to verified recipients only. Students cannot receive sign-in codes until this is granted |

## 2. The AWS estate, in dependency order

Each step's resources are used by the ones after it. Full instructions in the
Phase 1–10 register.

1. **MW-001** ECR repository (`campus-crush-api`) — holds the API image
2. **MW-008** GitHub Actions ↔ AWS via OIDC — lets CI push the image
3. **MW-002** RDS PostgreSQL 17, and **MW-006** its database roles
4. **MW-003** ElastiCache (Valkey) — cache, presence, rate limits
5. **MW-007** Secrets Manager, plus **MW-015** `AUTH_SECRET` and **MW-021** `FIELD_ENCRYPTION_KEYS`
6. **MW-004** ECS on Fargate + Application Load Balancer, and **MW-014** proxy trust
7. **MW-005** CloudFront + Route 53 — serves the app and routes `/v1` to the API
8. **MW-022** S3 photo bucket, and **MW-023** the task role for S3 and Rekognition
9. **MW-010/012** SES sending identity and the task role for email
10. **MW-018** IAM + ECS for Rekognition Face Liveness
11. **MW-038/039/040** CloudFront WebSocket upgrades, ALB idle timeout, Valkey pub/sub

At this point staging should serve the whole student journey. The register has a
"staging acceptance" checklist for exactly that.

## 3. Payments (new in this pass)

| ID | Task |
|---|---|
| **MW-041** | Live keys → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |
| **MW-042** | Prove it end to end against Razorpay **test** mode, including a tampered response and a duplicate webhook |
| **MW-043** | Webhook at `https://<domain>/v1/payments/webhook` → `RAZORPAY_WEBHOOK_SECRET`. **Without this, a student who closes the tab mid-payment pays and is not credited** |
| **MW-044** | A ₹99/month subscription plan — only if you want monthly billing. Until it exists the API refuses that plan rather than selling it |
| **MW-045** | CloudFront CSP entries for Checkout |

## 4. The operator console (new in this pass)

| ID | Task |
|---|---|
| **MW-046** | Create an account per person and enrol their authenticator app. The CLI prints the secret **once** |
| **MW-047** | Restrict `/admin` to your network or a separate host, and add a WAF rate limit on the sign-in |
| **MW-035** | Name who may act, and write down what earns a warning, a suspension or a ban |

Until MW-046 is done nobody can work the report queue, so this blocks taking
real users.

## 5. Before production

| ID | Task |
|---|---|
| **MW-048** | Branch protection requiring CI to pass. **Do this one early** — CI had been deleted, which is how eight failing tests reached `main` |
| **MW-016 / MW-025 / MW-045** | The Content-Security-Policy, including the photo bucket and Razorpay |
| **MW-019 / MW-020** | The liveness confidence threshold, and the consent notice (needs counsel) |
| **MW-024 / MW-028** | Photo moderation policy, and the report-review cadence |
| **MW-036** | CloudWatch alarm on `outbox_event_failed` — a stuck outbox means students stop hearing about matches and messages |

## 6. Product decisions still open

These are yours, not engineering's. All eleven were taken as defaults and are
recorded in [phase-11-20/DECISIONS.md](phase-11-20/DECISIONS.md).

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
