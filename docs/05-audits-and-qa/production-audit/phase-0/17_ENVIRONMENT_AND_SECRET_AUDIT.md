# 17 · Environment and Secret Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **No secret values appear in this document.** Variable names only.

## 1. What exists (VERIFIED)

| Item | Present? | Evidence |
|---|---|---|
| `.env` | No | file listing |
| `.env.example` | No (allowed by `.gitignore` via `!.env.example`, but absent) | `.gitignore` |
| `.env.local` / `.env.development` / `.env.production` | No | file listing |
| Configuration module reading env vars | No: **0** uses of `import.meta.env` or `process.env` in `src` | grep |
| Hard-coded configuration | `src/config/*.ts` (campus, plans, onboarding, discovery, signup, activities, rooms) | [01](01_REPOSITORY_INVENTORY.md) §5.5 |
| Secrets in code or history | None (scan in [11](11_SECURITY_AUDIT.md) §1) | VERIFIED |
| Personal data in fixtures | One named student-format email in `data/googleDemoAccounts.ts:8` (not a secret) | VERIFIED |

## 2. What is missing

- A typed configuration module for the frontend (public values only) and for the backend (validated at startup: fail fast on missing values).
- `.env.example` files documenting every variable (no values).
- A secrets store (AWS Secrets Manager / SSM Parameter Store) and IAM roles.
- Per-environment configuration (local / dev / staging / prod).
- Feature flags (Confessions, Music/Movie rooms, payments live, Google sign-in per college).
- CI secret scanning.

## 3. Where values belong

| Kind | Examples | Store |
|---|---|---|
| **Secrets** | DB password/URL, Redis auth, Razorpay key secret and webhook secret, Google client secret (if used), TMDB token, CloudFront private key, VAPID private key, CSRF/session signing keys | **AWS Secrets Manager** (rotation where possible). Injected into ECS tasks as secrets; never in images, repos or client bundles |
| **Server configuration (non-secret)** | Region, Cognito pool/client ids, bucket names, CDN base URL, rate-limit values, liveness threshold, log level, CORS origins | SSM Parameter Store or task environment |
| **Public client configuration** | API base URL, WebSocket URL, Google client id, Razorpay key id (public), liveness Region + identity pool id, CDN URL, error-tracking DSN | Build-time `VITE_*` or runtime `/config.json` |
| **Server constants (code)** | Plans and allowances (if not DB), option catalogues, onboarding limits, invitation TTL, report reasons | Versioned shared package |
| **Database data** | Colleges, domains, plans (if admin-editable), feature flags (optional) | PostgreSQL |
| **Feature flags** | `CONFESSIONS_ENABLED`, `PAYMENTS_LIVE`, `MEDIA_ROOMS_ENABLED`, `GOOGLE_SIGNIN_ENABLED` | Config service or DB table |

## 4. Future environment-variable inventory (TARGET; names only)

### 4.1 Frontend (public; safe to ship in the bundle)

| Variable | Purpose | Differs per env |
|---|---|---|
| `VITE_API_BASE_URL` | REST base (`/v1`) | yes |
| `VITE_WS_URL` | Socket.IO endpoint | yes |
| `VITE_CDN_BASE_URL` | Media CDN | yes |
| `VITE_GOOGLE_CLIENT_ID` | Sign in with Google | yes |
| `VITE_RAZORPAY_KEY_ID` | Checkout (public key id) | yes (test vs live) |
| `VITE_LIVENESS_REGION` | FaceLivenessDetector Region | maybe |
| `VITE_COGNITO_IDENTITY_POOL_ID` | Credentials for liveness streaming | yes |
| `VITE_ERROR_TRACKING_DSN` | Error reporting | yes |
| `VITE_APP_ENV` | local / dev / staging / prod banner and dev-only adapters | yes |

### 4.2 Backend

| Variable | Secret? | Purpose |
|---|---|---|
| `NODE_ENV`, `APP_ENV`, `PORT`, `LOG_LEVEL` | no | Runtime |
| `APP_BASE_URL`, `CORS_ORIGINS`, `COOKIE_DOMAIN` | no | Web security |
| `DATABASE_URL` | **yes** | PostgreSQL (Prisma) |
| `REDIS_URL` | **yes** | Presence, adapter, rate limits, BullMQ |
| `AWS_REGION` | no | Default Region (ap-south-1) |
| `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID`, `COGNITO_DOMAIN` | no | Auth |
| `COGNITO_APP_CLIENT_SECRET` | **yes** (if confidential client) | BFF auth |
| `GOOGLE_CLIENT_ID` | no | ID-token `aud` check |
| `GOOGLE_CLIENT_SECRET` | **yes** (code flow only) | — |
| `SES_FROM_ADDRESS`, `SES_CONFIGURATION_SET`, `SES_REGION` | no | Email |
| `MEDIA_BUCKET`, `MEDIA_UPLOAD_MAX_BYTES`, `MEDIA_KMS_KEY_ID` | no | Uploads |
| `CDN_BASE_URL`, `CDN_KEY_PAIR_ID` | no | Media delivery |
| `CDN_PRIVATE_KEY` | **yes** | Signed URLs (if used) |
| `LIVENESS_REGION`, `LIVENESS_CONFIDENCE_THRESHOLD`, `LIVENESS_MAX_ATTEMPTS`, `LIVENESS_OUTPUT_BUCKET` | no | Human verification |
| `MODERATION_MIN_CONFIDENCE` | no | Photo moderation |
| `RAZORPAY_KEY_ID` | no | Payments |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | **yes** | Signature and webhook verification |
| `RAZORPAY_PLAN_ID_WEEKLY`, `RAZORPAY_PLAN_ID_MONTHLY` | no | Subscriptions |
| `TMDB_API_TOKEN` | **yes** (only if the agreement exists) | Movie metadata |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | public / **yes** | Web push (P2) |
| `SESSION_SIGNING_KEY` / `CSRF_SECRET` | **yes** | Cookie sessions (BFF) |
| `FIELD_ENCRYPTION_KMS_KEY_ID` | no (key id) | App-level encryption of red-flag text |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` | no | Tracing |
| `RATE_LIMIT_*` | no | Abuse controls |
| `FEATURE_*` | no | Flags |

## 5. Differences across environments

| Concern | local | dev | staging | prod |
|---|---|---|---|---|
| Auth | Cognito dev pool (or a local stub, never built into prod) | Cognito dev | Cognito staging | Cognito prod (Essentials) |
| Email | Console/log transport or SES sandbox with verified inboxes | SES sandbox | SES production (restricted recipients) | SES production |
| Payments | Razorpay test | test | test | **live** |
| Liveness | Real (dev account) or a skipped step **behind a dev-only flag** | real | real | real |
| Data | Seed fixtures (fake) | synthetic | synthetic / anonymised | real |
| Logging | debug | info | info | info + alarms |
| Feature flags | all on | per test | release config | release config |
