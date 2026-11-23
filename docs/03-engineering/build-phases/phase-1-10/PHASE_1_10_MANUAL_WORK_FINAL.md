# Phase 1–10: manual work, final checklist

Everything code can't do, grouped by when it must be done. The source of truth
is [MANUAL_WORK_REQUIRED.md](MANUAL_WORK_REQUIRED.md) (MW-001 to MW-034); each
item below repeats its row's instructions, so this page can be worked through
on its own. **No secret values appear here**: "secret: yes" means the value goes
into AWS Secrets Manager (or the CI secret store), never into Git.

Nothing here is needed for local development or CI: Docker Compose provides
PostgreSQL, Valkey, Mailpit and RustFS, and the local liveness and moderation
stand-ins are refused by configuration anywhere else.

| Group | Items | Meaning |
|---|---|---|
| **A. Must do before staging** | 17 | Without these the API can't be deployed, sign in, verify or store photos in staging |
| **B. Must do before production** | 12 | Launch blockers: email at scale, headers, policy and legal decisions, and the two features that are still previews (MW-032, MW-034) |
| **C. Optional / future** | 5 | Not needed for a Free-only launch on the launch campus |

## A. Must do before staging

In this order: each step's resources are used by the ones after it.

| ID | Task | Blocks |
|---|---|---|
| MW-009 | Domain, Route 53, ACM | Staging deploy |
| MW-001 | Amazon ECR | Staging deploy |
| MW-008 | GitHub Actions + AWS IAM (OIDC) | Staging deploy |
| MW-002 | Amazon RDS for PostgreSQL 17 | Staging deploy |
| MW-006 | RDS PostgreSQL roles | Staging deploy |
| MW-003 | Amazon ElastiCache (Valkey) | Staging deploy |
| MW-007 | AWS Secrets Manager | Staging deploy |
| MW-015 | AWS Secrets Manager: `AUTH_SECRET` | Staging deploy |
| MW-021 | AWS Secrets Manager: `FIELD_ENCRYPTION_KEYS` | Staging deploy |
| MW-004 | Amazon ECS on Fargate + Application Load Balancer | Staging deploy |
| MW-014 | ECS task definition: proxy trust | Staging deploy |
| MW-005 | Amazon CloudFront (+ Route 53) | Staging deploy |
| MW-010 | Amazon SES: sending identity | Sign-in in staging |
| MW-012 | IAM: ECS task role for email | Sign-in in staging |
| MW-018 | IAM + ECS: Rekognition Face Liveness | Sign-up in staging |
| MW-022 | Amazon S3: photo bucket | Photos in staging (onboarding needs 2 photos) |
| MW-023 | IAM: API task role for S3 and Rekognition moderation | Photos in staging |

### MW-009: Domain, Route 53, ACM

*Phase 3 · staging, production · secret: no · blocks: Staging deploy · OPEN*

- **Why:** HTTPS origins (required by startup validation) and the same-origin API routing
- **Where:** Register or choose the domain; Route 53 hosted zone; ACM certificates for the app domain (us-east-1 for CloudFront) and the ALB region
- **Value / configuration:** `CORS_ALLOWED_ORIGINS=https://<app-domain>`, CloudFront alternate domain names
- **Done when:** `https://<app-domain>` serves the SPA; `/v1/*` reaches the API
- **Verify:** `curl -I https://<app-domain>/health/live` → 200 with HSTS

### MW-001: Amazon ECR

*Phase 1 · staging, production · secret: no · blocks: Staging deploy · OPEN*

- **Why:** Store the API image built from `backend/Dockerfile`
- **Where:** AWS console → ECR → Create repository (`campus-crush-api`), scan on push, immutable tags
- **Value / configuration:** Repository URI → used by CI (MW-008)
- **Done when:** Image pushed by CI
- **Verify:** `aws ecr describe-images --repository-name campus-crush-api` lists the tag

### MW-008: GitHub Actions + AWS IAM (OIDC)

*Phase 3 · CI, staging, production · secret: no · blocks: Staging deploy · OPEN*

- **Why:** CI (already in the repo) and future deploys without long-lived AWS keys
- **Where:** GitHub: Actions enabled; environments `staging` and `production` (production requires a reviewer). AWS IAM: OIDC identity provider `token.actions.githubusercontent.com`; role `campus-crush-deploy` trusting this repository's `main` branch and environments, allowed to push to ECR (MW-001) and update the ECS services
- **Value / configuration:** Role ARN as a GitHub environment variable (not a secret)
- **Done when:** Pushes run `ci.yml` green; deploy workflows can assume the role
- **Verify:** Actions tab: the `ci` workflow passes on `main`; `aws sts get-caller-identity` inside a test workflow prints the role. **Follow-up:** pin third-party actions to commit SHAs

### MW-002: Amazon RDS for PostgreSQL 17

*Phase 1 · staging, production · secret: **yes** · blocks: Staging deploy · OPEN*

- **Why:** System of record
- **Where:** AWS console → RDS → Create database (PostgreSQL 17, Multi-AZ for production, encryption on, automated backups ≥ 7 days, private subnets, no public access)
- **Value / configuration:** `DATABASE_URL` = `postgresql+asyncpg://<user>:<password>@<endpoint>:5432/<db>`
- **Done when:** API can connect; migrations apply
- **Verify:** `GET /health/ready` shows `database: ok`; `alembic upgrade head` succeeds from the deploy job

### MW-006: RDS PostgreSQL roles

*Phase 2 · staging, production · secret: **yes** · blocks: Staging deploy · OPEN*

- **Why:** Least privilege: the running API must not be able to alter the schema
- **Where:** `psql` as the RDS master user, once per environment: create role `campus_crush_migrator` (owner of `public` and `private` objects) and `campus_crush_app` (USAGE on both schemas, SELECT/INSERT/UPDATE/DELETE on all tables, default privileges for future tables)
- **Value / configuration:** Two connection strings: `DATABASE_URL` (app role) for the API task, and a migrator URL for the one-off migration task
- **Done when:** The API runs DML only; migrations run as the owner
- **Verify:** As the app role: `CREATE TABLE x(i int)` fails; `alembic upgrade head` succeeds as the migrator

### MW-003: Amazon ElastiCache (Valkey)

*Phase 1 · staging, production · secret: **yes** (auth token) · blocks: Staging deploy · OPEN*

- **Why:** Rate limits and short-lived counters
- **Where:** AWS console → ElastiCache → Valkey, in-transit encryption **on**, AUTH token or IAM auth, private subnets
- **Value / configuration:** `REDIS_URL` = `rediss://…` (TLS is enforced by config validation)
- **Done when:** API reaches Valkey over TLS
- **Verify:** `/health/ready` shows `redis: ok`

### MW-007: AWS Secrets Manager

*Phase 3 · development, staging, production · secret: **yes** · blocks: Staging deploy · OPEN*

- **Why:** Deliver secrets to the API at runtime without files or keys
- **Where:** Secrets Manager: one secret per value (or one JSON secret per environment) named `campus-crush/<env>/<NAME>`; ECS task definition `secrets` → `valueFrom` ARN; task **execution** role allowed `secretsmanager:GetSecretValue` on `campus-crush/<env>/*` only
- **Value / configuration:** Every variable marked **S** in `docs/03-engineering/build-phases/phase-03/ENVIRONMENT.md`
- **Done when:** The task starts with secrets injected; nothing secret is in the task definition's plain `environment`
- **Verify:** ECS task definition JSON shows only `valueFrom` for secrets; the API starts (startup validation would fail otherwise)

### MW-015: AWS Secrets Manager: `AUTH_SECRET`

*Phase 4 · development, staging, production · secret: **yes** · blocks: Staging deploy · OPEN*

- **Why:** HMAC key for sign-in codes and IP hashes
- **Where:** `python -c "import secrets; print(secrets.token_urlsafe(48))"` on a trusted machine → Secrets Manager `campus-crush/<env>/AUTH_SECRET` (a different value per environment) → task definition `secrets`
- **Value / configuration:** `AUTH_SECRET`
- **Done when:** API starts (startup validation refuses short or placeholder values when deployed)
- **Verify:** Task starts; `/health/ready` 200; an emailed code verifies

### MW-021: AWS Secrets Manager: `FIELD_ENCRYPTION_KEYS`

*Phase 7 · development, staging, production · secret: **yes** · blocks: Staging deploy · OPEN*

- **Why:** Red flags in a student's own words and onboarding drafts are encrypted with it
- **Where:** `python -c "import secrets; print(secrets.token_urlsafe(32))"` on a trusted machine → secret `campus-crush/<env>/FIELD_ENCRYPTION_KEYS` = `k1:<secret>` → task definition `secrets`. Keep the maximum deletion-recovery window; never delete a key while data encrypted with it exists
- **Value / configuration:** `k1:<secret>`
- **Done when:** API starts (startup refuses short or placeholder keys when deployed); red flags round-trip
- **Verify:** Complete onboarding in staging with a written red flag; `GET /v1/profile/me/private-preferences` returns it; the `private.red_flags` row holds ciphertext

### MW-004: Amazon ECS on Fargate + Application Load Balancer

*Phase 1 · staging, production · secret: env: mixed · blocks: Staging deploy · OPEN*

- **Why:** Run the API container
- **Where:** ECS service (2+ tasks in production), ALB target group health check path **`/health/ready`**, deregistration delay ≥ 25 s (the image stops gracefully within 20 s), HTTPS listener
- **Value / configuration:** Task definition env vars from Phase 3 ENVIRONMENT.md; secrets from Secrets Manager (MW-006)
- **Done when:** Healthy targets
- **Verify:** Target group shows healthy; `curl https://<app>/health/live` → `{"status":"ok"}`

### MW-014: ECS task definition: proxy trust

*Phase 4 · staging, production · secret: no · blocks: Staging deploy · OPEN*

- **Why:** Per-IP rate limits and audit need the real client IP; only the load balancer may set it
- **Where:** Task definition `environment`: `FORWARDED_ALLOW_IPS=<VPC CIDR>` (e.g. `10.0.0.0/16`). Security group of the API tasks: inbound 8000 **only** from the ALB's security group
- **Value / configuration:** `FORWARDED_ALLOW_IPS`
- **Done when:** Rate limits key on each visitor's address
- **Verify:** Request `/v1/auth/email/start` with a forged `X-Forwarded-For: 1.2.3.4` from two networks: they're counted separately and the forged value is ignored (the right-most, ALB-appended address is used)

### MW-005: Amazon CloudFront (+ Route 53)

*Phase 1 · staging, production · secret: no · blocks: Staging deploy · OPEN*

- **Why:** Serve the SPA and route `/v1/*` and `/health/*` to the ALB on **the same domain**, which keeps the session cookie first-party
- **Where:** CloudFront distribution: default origin = S3 (SPA), behaviour `/v1/*` → ALB origin (all methods, forward cookies and the `Idempotency-Key` / `X-Request-ID` headers, caching disabled)
- **Value / configuration:** App domain (MW-007)
- **Done when:** App and API share an origin
- **Verify:** Browser devtools: `/v1/auth/session` request goes to the app domain and receives the cookie

### MW-010: Amazon SES: sending identity

*Phase 4 · staging, production · secret: no · blocks: Sign-in in staging · OPEN*

- **Why:** Sign-in codes must reach real inboxes (college mail servers reject unauthenticated mail)
- **Where:** SES console (the `SES_REGION`, e.g. ap-south-1) → Verified identities → **domain** identity for the sending domain; Easy DKIM (2048-bit) CNAMEs in Route 53; custom MAIL FROM subdomain (SPF via its MX/TXT); DMARC TXT record (`p=quarantine` or stricter) on the domain
- **Value / configuration:** `EMAIL_FROM=Campus Crush <no-reply@<domain>>`, `EMAIL_TRANSPORT=ses`, `SES_REGION=<region>`
- **Done when:** Identity status "Verified", DKIM "Successful"
- **Verify:** Send a code to a mailbox you control; its headers show `dkim=pass`, `spf=pass`, `dmarc=pass`

### MW-012: IAM: ECS task role for email

*Phase 4 · staging, production · secret: no · blocks: Sign-in in staging · OPEN*

- **Why:** The API sends email with its task role; no access keys exist
- **Where:** IAM → the API **task** role → inline policy: `ses:SendEmail` and `ses:SendRawEmail` on the domain identity ARN and the configuration-set ARN only, with condition `ses:FromAddress` = the `EMAIL_FROM` address
- **Value / configuration:** Policy attached to the task role
- **Done when:** Only the API can send, only as that address
- **Verify:** Sign-in email succeeds in staging; `aws ses send-email` as another role is denied

### MW-018: IAM + ECS: Rekognition Face Liveness

*Phase 6 · development, staging, production · secret: no · blocks: Sign-up in staging · OPEN*

- **Why:** Real human verification; the browser needs credentials that can only start a check
- **Where:** IAM: role `campus-crush-liveness-client` with trust policy allowing only the API **task role** to `sts:AssumeRole`, and permission policy allowing only `rekognition:StartFaceLivenessSession`. API task role: `rekognition:CreateFaceLivenessSession`, `rekognition:GetFaceLivenessSessionResults`, `sts:AssumeRole` on that role ARN. Task definition env: `LIVENESS_PROVIDER=aws_rekognition`, `LIVENESS_REGION=ap-south-1`, `LIVENESS_CLIENT_ROLE_ARN=<arn>`
- **Value / configuration:** Role ARN (not secret)
- **Done when:** Sign-up's camera step shows AWS's check and a real person passes
- **Verify:** Staging: complete sign-up on a phone and a laptop (pass); hold a photo up to the camera (not passed); `liveness_sessions` rows show `aws_rekognition` with confidence

### MW-022: Amazon S3: photo bucket

*Phase 8 · staging, production · secret: no · blocks: Photos in staging (onboarding needs 2 photos) · OPEN*

- **Why:** Profile photos need private, durable object storage the browser can upload to directly
- **Where:** S3 → create `campus-crush-media-<env>`: Object Ownership *bucket owner enforced*, **Block all public access on**, default encryption SSE-S3, versioning off; bucket policy denying non-TLS; CORS (POST, GET from `https://<app-domain>`); lifecycle: expire `uploads/` after 1 day, abort incomplete multipart after 1 day. Exact JSON: `docs/03-engineering/build-phases/phase-08/MANUAL_SETUP.md`
- **Value / configuration:** `MEDIA_BUCKET=campus-crush-media-<env>`, `MEDIA_REGION=<region>`; `MEDIA_S3_ENDPOINT_URL` and `MEDIA_*_KEY` **unset** (refused when deployed)
- **Done when:** Uploads land in the bucket; nothing is public
- **Verify:** `aws s3api get-public-access-block` shows four `true`; an app upload creates `media/<asset>/large.jpg` + `small.jpg` and leaves `uploads/` empty; a photo URL without its query string → 403

### MW-023: IAM: API task role for S3 and Rekognition moderation

*Phase 8 · development, staging, production · secret: no · blocks: Photos in staging · OPEN*

- **Why:** The API signs upload forms and photo URLs and moderates photos with its task role (no keys)
- **Where:** IAM → the API **task** role → inline policy: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::campus-crush-media-<env>/*`; `rekognition:DetectModerationLabels`
- **Value / configuration:** `MEDIA_MODERATION_PROVIDER=aws_rekognition`, `MEDIA_MODERATION_REGION=<region>` (`local_dev` is refused when deployed)
- **Done when:** Photos process and are moderated by Rekognition
- **Verify:** Staging upload reaches the grid; log `media_job_finished outcome=ready`; the asset's `moderation.provider` = `aws_rekognition`

### Staging acceptance (after group A)

Run through this once on staging, from a phone on mobile data:

1. Open the staging URL: the landing page loads over HTTPS, with no console errors.
2. **Join** with a real `@mitsgwl.ac.in` address you own: the code arrives by email
   (SES), and a wrong code says how many tries are left.
3. The live check runs Amazon Rekognition Face Liveness (not "Local development
   check"): it passes for a real face and fails for a photo of a face held up
   to the camera.
4. Answer the 16 questions with two real photos. Close the browser halfway and
   reopen it: onboarding resumes. The photos appear after processing.
5. `GET /health/ready` shows `database: ok` and `redis: ok`. The API logs are JSON,
   with request ids, and no codes, emails or tokens in them.
6. With a second test account on the same campus: Discover shows each to the
   other, with reasons. Pass, Undo, Like, then like back: the Match Moment shows,
   and both see the match in Matches.
7. Like until "No likes left" on a Free account: the 8th like is refused, and a
   reload still shows 0.
8. Grant the tester Crush+ (`python -m app.cli plans grant … --days 1`), then
   check Profile → Likes & plan shows 25. Revoke it.
9. Report and block the second account from the first: each disappears for the
   other, and the report is in `reports` with status `open`.

## B. Must do before production

| ID | Task | Blocks |
|---|---|---|
| MW-011 | Amazon SES: production access + events | Production launch |
| MW-016 | CloudFront response headers policy (CSP) | Production launch |
| MW-025 | CloudFront CSP: photo origin (extends MW-016) | Production launch (with MW-016) |
| MW-019 | Liveness threshold | Production launch |
| MW-020 | Legal: liveness consent and notice | Production launch |
| MW-024 | Trust & Safety: photo moderation policy | Production launch |
| MW-028 | Trust & Safety: reviewing reports | Production launch |
| MW-029 | Product decision: "Show me" and identities | Production launch |
| MW-033 | Product decision: the intent filter | Production (product rule) |
| MW-031 | Operations: plan grants | Nothing technical |
| MW-032 | Product/Engineering: real Duos | **Public launch** |
| MW-034 | Product/Engineering: Confessions | **Public launch** |

### MW-011: Amazon SES: production access + events

*Phase 4 · production (staging may stay in the sandbox with verified test inboxes) · secret: no · blocks: Production launch · OPEN*

- **Why:** New SES accounts are in the sandbox (only verified recipients); bounces and complaints must be watched
- **Where:** SES console → Account dashboard → Request production access (use case: transactional one-time sign-in codes, no marketing). Create configuration set `campus-crush-auth` with event destination (SNS or CloudWatch) for Bounce, Complaint, Reject; keep account-level suppression list on for bounces and complaints
- **Value / configuration:** `SES_CONFIGURATION_SET=campus-crush-auth`
- **Done when:** Sending quota > 200/day; events recorded
- **Verify:** SES dashboard shows "Production access"; a test to `bounce@simulator.amazonses.com` appears as a Bounce event

### MW-016: CloudFront response headers policy (CSP)

*Phase 4 · staging, production · secret: no · blocks: Production launch · OPEN*

- **Why:** When a Content-Security-Policy is added at the CDN, Google's sign-in script and frame must stay allowed
- **Where:** CloudFront → Policies → Response headers → CSP including `script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/ https://cdn.liveness.rekognition.amazonaws.com https://streaming-rekognition.ap-south-1.amazonaws.com wss://streaming-rekognition.ap-south-1.amazonaws.com; worker-src blob:; media-src blob: mediastream:; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style` (+ HSTS, `X-Content-Type-Options`, `Referrer-Policy`). Phase 6 added the liveness entries
- **Value / configuration:** Policy attached to the distribution's default behaviour
- **Done when:** App works with the CSP enforced
- **Verify:** Browser console shows no CSP violations on Join (with MW-013 configured) and in Discover

### MW-025: CloudFront CSP: photo origin (extends MW-016)

*Phase 8 · staging, production · secret: no · blocks: Production launch (with MW-016) · OPEN*

- **Why:** With a CSP enforced, the browser must still upload to and load images from the bucket
- **Where:** Add `https://campus-crush-media-<env>.s3.<region>.amazonaws.com` to `img-src` and `connect-src` in the response-headers policy
- **Value / configuration:** CSP directives
- **Done when:** Uploads and photos work under the CSP
- **Verify:** No CSP violations in the console while uploading and viewing photos

### MW-019: Liveness threshold

*Phase 6 · staging, production · secret: no · blocks: Production launch · OPEN*

- **Why:** The default (80) must be confirmed with real devices and lighting
- **Where:** Staging tries (MW-018), then set `LIVENESS_CONFIDENCE_THRESHOLD` if needed (50–100)
- **Value / configuration:** Number
- **Done when:** Real students pass on the first or second try; photos and screens don't
- **Verify:** Pass rates from `liveness_sessions` (status, confidence)

### MW-020: Legal: liveness consent and notice

*Phase 6 · production · secret: no · blocks: Production launch · OPEN*

- **Why:** Face video is processed by a third party (AWS) for verification
- **Where:** Counsel reviews the HumanIntro and Privacy wording against India's DPDP Act 2023 (notice, purpose, consent) and AWS's data-processing terms for Rekognition in `ap-south-1`
- **Value / configuration:** Approved wording
- **Done when:** Wording signed off
- **Verify:** Written approval stored with the launch checklist

### MW-024: Trust & Safety: photo moderation policy

*Phase 8 · production · secret: no · blocks: Production launch · OPEN*

- **Why:** The launch policy (`BLOCKED_LABELS`, threshold 80) is an engineering default
- **Where:** Review `backend/app/modules/media/moderation.py` `BLOCKED_LABELS` and `MEDIA_MODERATION_MIN_CONFIDENCE` with the community-standards owner; decide the appeal path for a wrongly refused photo
- **Value / configuration:** List of blocked Rekognition labels; threshold 50–100
- **Done when:** A documented, approved policy
- **Verify:** A reference set of allowed/refused photos behaves as decided in staging

### MW-028: Trust & Safety: reviewing reports

*Phase 9 · production · secret: no · blocks: Production launch · OPEN*

- **Why:** Reports are stored and hide the person for the reporter, but there is no moderator tool yet
- **Where:** Name an owner and a cadence (e.g. daily); until the admin tool exists, review `reports WHERE status = 'open'` read-only, suspend accounts that break the guidelines (`users.status = 'suspended'` removes them from everyone's Discover) and set the report's status (query in `docs/03-engineering/build-phases/phase-09/MANUAL_SETUP.md`)
- **Value / configuration:** Owner, cadence, escalation path for harassment and safety reports
- **Done when:** Every report is looked at within the agreed time
- **Verify:** A test report in staging is found, decided and marked `actioned`/`dismissed`

### MW-029: Product decision: "Show me" and identities

*Phase 9 · production · secret: no · blocks: Production launch · OPEN*

- **Why:** "Show me" is one-way (as in the app): Women → identity *woman*, Men → *man*; non-binary, self-described and private identities appear only under Everyone (the default)
- **Where:** Product (with the community) confirms or changes the rule (two-way preferences, or letting each student choose which groups include them)
- **Value / configuration:** Decision recorded in `docs/03-engineering/build-phases/phase-09/MANUAL_SETUP.md`
- **Done when:** A documented, deliberate rule
- **Verify:** Discover tests updated to the decided rule

### MW-033: Product decision: the intent filter

*Phase 9 · production · secret: no · blocks: Production (product rule) · OPEN*

- **Why:** The product rule is "intent is a signal, not a filter", but Discover's filters (from the prototype, kept in Phase 9) include "What they're looking for": a viewer who opts in sees only people with the chosen intents. Nobody is hidden by default
- **Where:** Product decides: keep it as the viewer's opt-in narrowing (and reword the rule), or remove the group from the filter sheet and Preferences and drop `intentions` from `DiscoveryFilters` (server and app)
- **Value / configuration:** Decision recorded in `docs/production`
- **Done when:** The filters match the product rule
- **Verify:** Discover → Adjust filters: the groups shown agree with the decision; `GET /v1/discovery/count?intentions=…` is accepted or refused accordingly

### MW-031: Operations: plan grants

*Phase 10 · staging, production · secret: no · blocks: Nothing technical · OPEN*

- **Why:** Until payments exist, an operator grant is the only way onto a paid plan (testers, support gestures)
- **Where:** Decide who may run `python -m app.cli plans grant / revoke / show` (a one-off ECS task with the database secret), what the `--note` must say, and a monthly review of `audit_logs` where `action LIKE 'plan.%'`
- **Value / configuration:** Named owners; review cadence
- **Done when:** Grants are rare, noted and reviewed
- **Verify:** [phase-10/MANUAL_SETUP.md](../phase-10/MANUAL_SETUP.md) staging steps: grant → 25 likes → revoke → 7

### MW-032: Product/Engineering: real Duos

*Phase 10 · production · secret: no · blocks: **Public launch** · OPEN*

- **Why:** Matches are real (server), but the Duo a match opens runs on the device with a simulated partner, and that partner is now a real matched student: the preview writes replies, answers and presence under their name (disclosed only in the Duo's settings)
- **Where:** Build roadmap Phases 13–17 (realtime, chat, activities, rooms, Duo lifecycle) on the server's `matchId`; until then keep the preview disclosure
- **Value / configuration:** -
- **Done when:** Two matched students reach each other in their Duo
- **Verify:** Two real accounts exchange a message in staging

### MW-034: Product/Engineering: Confessions

*Phase 1–10 final audit · production · secret: no · blocks: **Public launch** · OPEN*

- **Why:** The Confessions tab is still a local preview: its campus posts are bundled in the app (written as if by students), and what a student posts, loves or reports stays in their browser. Real students would read invented posts
- **Where:** Build Confessions on the server (roadmap Phase 18: posts, loves, reports into moderation, the identifying-content guard server-side), or hide the tab until then (a product decision: the nav has four tabs by design)
- **Value / configuration:** Decision, then the phase
- **Done when:** No bundled post is shown to a real student
- **Verify:** A new account's Confessions tab shows only posts real students made (none on a fresh campus)

## C. Optional / future

| ID | Task | Blocks |
|---|---|---|
| MW-013 | Google Cloud: OAuth client (Sign in with Google) | Google sign-in only (email codes work without it) |
| MW-017 | Colleges (operator CLI) | Each new campus (not the launch) |
| MW-026 | ECS: separate photo worker (optional) | — (optional) |
| MW-027 | CloudFront for photos (optional) | — (optional) |
| MW-030 | Razorpay: payments for Crush+ | Selling paid plans (a Free-only launch is not blocked) |

### MW-013: Google Cloud: OAuth client (Sign in with Google)

*Phase 4 · development, staging, production (separate clients recommended) · secret: no · blocks: Google sign-in only (email codes work without it) · OPEN*

- **Why:** "Continue with Google" is hidden until a client id is configured
- **Where:** Google Cloud console → new project `campus-crush` → OAuth consent screen (External; app name, support email, logo, **authorized domain** = app domain, privacy policy URL `/privacy`, terms URL; scopes: `openid`, `email`, `profile` only; publish to production) → Credentials → OAuth client ID → **Web application** → Authorized JavaScript origins = `https://<app-domain>` (and the staging domain; `http://localhost:5173` only on a separate dev client). No redirect URIs are needed (popup + ID token) and **no client secret is used**
- **Value / configuration:** `GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com` (plain env var, public)
- **Done when:** The Google button appears on Join; signing in returns to the app signed in
- **Verify:** On staging: Join → Continue with Google → pick a college account → "College verified ✓"; `auth_identities` has a `google` row

### MW-017: Colleges (operator CLI)

*Phase 5 · staging, production · secret: no · blocks: Each new campus (not the launch) · OPEN*

- **Why:** Only the launch college (MITS Gwalior, `mitsgwl.ac.in`) is seeded; every other campus must be added deliberately
- **Where:** One-off ECS task with the API task definition, command `python -m app.cli colleges add …` then `add-domain …`. Pass `--google` only after `nslookup -type=mx <domain>` shows Google Workspace
- **Value / configuration:** College slug, name, city; each email domain; Google allowed yes/no
- **Done when:** Students on the new domain can join
- **Verify:** `python -m app.cli colleges list`; `GET /v1/colleges`; a test address on the domain receives a code

### MW-026: ECS: separate photo worker (optional)

*Phase 8 · production · secret: no · blocks: — (optional) · OPEN*

- **Why:** Move photo processing off the API tasks when volume grows
- **Where:** ECS service with the same image and task role, command `python -m app.worker`, no load balancer; set `MEDIA_WORKER=external` on the API
- **Value / configuration:** `MEDIA_WORKER`
- **Done when:** API tasks only queue; the worker processes
- **Verify:** API logs no `media_worker_started`; the worker does; uploads still become ready

### MW-027: CloudFront for photos (optional)

*Phase 8 · production · secret: **yes** (private key) · blocks: — (optional) · OPEN*

- **Why:** Lower latency and egress cost at scale
- **Where:** CloudFront distribution over the bucket with Origin Access Control; key group whose private key lives in Secrets Manager; switch `ObjectStorage.view_url` to CloudFront signed URLs
- **Value / configuration:** Distribution domain, key group id; private key **secret**
- **Done when:** Photos served from the CDN, bucket still private
- **Verify:** Photo URLs point at the distribution; bucket access still denied publicly

### MW-030: Razorpay: payments for Crush+

*Phase 10 · staging, production · secret: **yes** (key secret, webhook secret) · blocks: Selling paid plans (a Free-only launch is not blocked) · OPEN*

- **Why:** Paid plans can't be bought; the app says payments open soon, and everyone is on Free unless an operator grants a plan
- **Where:** Razorpay dashboard: account + KYC, settlement bank account; subscription plans for ₹29/week and ₹99/month matching the `plans` table; webhook endpoint (added by the payments phase, roadmap 20); Legal: pricing, renewal and refund terms
- **Value / configuration:** Key id (not secret); key secret and webhook secret in Secrets Manager
- **Done when:** Checkout → server-verified payment → signed webhook writes `entitlements`; the app's success callback grants nothing
- **Verify:** Staging: a test-mode purchase changes `GET /v1/me/like-quota` to 25 only after the webhook arrives
