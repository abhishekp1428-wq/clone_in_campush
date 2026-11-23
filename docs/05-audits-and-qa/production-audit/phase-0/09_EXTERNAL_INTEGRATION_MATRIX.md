# 09 · External Integration Matrix

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Provider facts come from **official documentation** fetched or searched on 2026-09-24 (sources in §4). Anything not confirmed from an official page is labelled PARTIALLY VERIFIED or INFERRED. No credentials exist in the repo (VERIFIED, [17](17_ENVIRONMENT_AND_SECRET_AUDIT.md)).

## 1. Current external dependencies at runtime (CURRENT, VERIFIED)

| Dependency | Used for | Where | Status | Action |
|---|---|---|---|---|
| `i.pravatar.cc` | Face photos of the 14 bundled students, demo-photo pools, landing imagery | `data/demoPhotos.ts:5,10,18-37` | **PRODUCTION RISK** (real people's faces; third-party availability; no agreement) | Remove from production |
| `picsum.photos` | Lifestyle photos, preview placeholder, "generated" demo photos | `data/demoPhotos.ts:7,12,30-44` | UI DEMO → remove | Owned or local assets |
| Google Fonts | none any more (self-hosted in `public/fonts`) | `index.css` `@font-face` | REMOVED | Keep self-hosted; add the OFL licence files |
| Any SDK, API, analytics, tracker, error reporter | **none** | `package.json`, grep | MISSING (by design so far) | See §2 |

## 2. Production integration matrix (TARGET)

| Provider | Purpose | Current integration | Required production integration | Credentials | Env vars (names only) | Webhook? | Security concerns | Current API status (official docs, 2026-09-24) | Provider limitations | Cost notes |
|---|---|---|---|---|---|---|---|---|---|---|
| **Amazon Cognito** (user pool) | Passwordless email OTP, Google federation, tokens, sign-out | None (`MockOtpService`, `LocalAuthService`) | User pool with **choice-based `USER_AUTH` flow + `EMAIL_OTP`**; app client without a secret for PKCE, or confidential for a BFF; Google IdP; groups for admin | IAM role for the API (no static keys); app client id; (client secret if confidential, in Secrets Manager) | `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID`, `COGNITO_REGION`, `COGNITO_DOMAIN` | No (Lambda triggers optional) | Enumeration, OTP brute force, token storage | Email OTP sign-in **requires the Essentials feature plan (or higher) and an Amazon SES email configuration** (`DEVELOPER`), per the Cognito email-settings table (VERIFIED). Passwordless was announced Nov 2024 (VERIFIED) | The default Cognito email (`COGNITO_DEFAULT`) has a daily limit "below the required delivery volume" for production (VERIFIED). A Mumbai (`ap-south-1`) pool may use SES identities in Mumbai, N. Virginia, Oregon or Ireland (VERIFIED); code lifetime and length are Cognito-controlled (UNKNOWN exact values) | Essentials is priced per MAU (confirm current pricing) |
| **Amazon SES** | OTP delivery (via Cognito) and transactional email (security notices, receipts) | None | Verified domain identity (DKIM, SPF, custom MAIL FROM, DMARC); **production access**; configuration set; bounce and complaint handling (SNS → suppression) | IAM role | `SES_FROM_ADDRESS`, `SES_CONFIGURATION_SET`, `SES_REGION` | Event destinations (SNS) | Spoofing (DMARC), bounces hurt reputation | **Sandbox is per Region**: send only to verified addresses; **200 messages / 24 h; 1 message/second**. Production access is requested via console or CLI; initial response within 24 h (VERIFIED) | Sandbox blocks all real users until production access | Per-email pricing (confirm) |
| **Google Identity** (Sign in with Google) | "Continue with Google" | Fictional popup (`GoogleOAuthPopup`, M-05) | GIS button or Cognito hosted UI federation. Server verifies the ID token: signature (Google JWKS), `aud` = our client id, `iss` = `accounts.google.com` / `https://accounts.google.com`, `exp`, **`email_verified`, `hd` ∈ allowed domains** | OAuth client id (public); client secret only for code flow (Secrets Manager) | `GOOGLE_CLIENT_ID`, (`GOOGLE_CLIENT_SECRET`) | No | Relying on the email domain alone is insufficient; Google says to check `hd` (VERIFIED). Use a nonce for replay protection | Google is authoritative for an address only when `email_verified` is true **and** `hd` is set (Workspace), or for `@gmail.com` (VERIFIED) | **The college domain's MX records point to Google (`aspmx.l.google.com`)**, so `mitsgwl.ac.in` mail is Google-hosted (VERIFIED by DNS lookup 2026-09-24), which makes `hd`-based verification viable (INFERRED: confirm with a real college account). Other colleges may not be Google-hosted | Free |
| **Amazon Rekognition Face Liveness** | Human verification at sign-up | `MockLivenessService` (always passes) | Backend `CreateFaceLivenessSession` → client **Amplify UI `FaceLivenessDetector`** (streams via `StartFaceLivenessSession`) → backend `GetFaceLivenessSessionResults` (confidence score, reference image, audit images) → threshold decision stored in `Verification` | IAM role for the API; the client needs **scoped AWS credentials** for the streaming call (typically a Cognito identity pool) | `LIVENESS_REGION`, `LIVENESS_CONFIDENCE_THRESHOLD`, `LIVENESS_OUTPUT_BUCKET` (optional), `COGNITO_IDENTITY_POOL_ID` | No | Biometric data (India DPDP: personal data; minimise retention); spoofing is handled by the provider; never trust the client's "pass" | Available in regions including **ap-south-1 (Mumbai)**, us-east-1, us-west-2, eu-west-1, ap-northeast-1 (VERIFIED in the prior research session) | The provider owns the camera UI (the current blink UI can't be kept; [10](10_AUTH_AND_VERIFICATION_AUDIT.md) §4); results available for a limited time after the session (confirm) | Per-check pricing (confirm) |
| **Amazon S3** | Photo storage (+ liveness artefacts if stored) | `LocalPhotoStore` (localStorage) | Private bucket(s), **presigned POST** with `content-length-range` and content-type conditions; per-user key prefixes; Block Public Access; SSE-KMS; lifecycle rules | IAM role | `MEDIA_BUCKET`, `MEDIA_UPLOAD_MAX_BYTES`, `KMS_KEY_ID` | S3 event → SQS/EventBridge for processing | Upload abuse, content type spoofing, EXIF GPS leakage, public buckets | Standard (not re-fetched in Phase 0; PARTIALLY VERIFIED from general AWS knowledge) | — | Storage + requests |
| **Amazon CloudFront** | Image CDN (+ SPA hosting) | none | Origin Access Control to the private bucket; signed URLs or cookies if photos must not be hot-linkable; resized variants; security headers (CSP, HSTS) via response-headers policy | Key pair for signed URLs (Secrets Manager) | `CDN_BASE_URL`, `CDN_KEY_PAIR_ID`, `CDN_PRIVATE_KEY` (secret) | No | Private photo leakage via guessable URLs | Not re-fetched in Phase 0 (PARTIALLY VERIFIED) | — | Data transfer |
| **Image moderation** (e.g. Rekognition `DetectModerationLabels`) | Screen uploaded photos | None | Async job after upload; human review queue for borderline labels | IAM | `MODERATION_MIN_CONFIDENCE` | No | False negatives; appeals | Not researched in Phase 0 (UNKNOWN) | — | Per image |
| **Razorpay** | Crush+ weekly and monthly payments | None (`choosePlan` is free) | Plans + **Subscriptions** API; Checkout on the client; server verifies the Checkout signature; **webhooks** (`subscription.*`, `payment.*`) verified with `X-Razorpay-Signature` = HMAC-SHA256 of the **raw body** with the webhook secret; idempotent by event id | Key id (public), key secret, webhook secret (Secrets Manager) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_WEEKLY`, `RAZORPAY_PLAN_ID_MONTHLY` | **Yes** | Payment spoofing if the client is trusted; replayed webhooks; raw-body parsing must happen before JSON parsing | Plan `period` ∈ daily / weekly / monthly / yearly with an `interval` (daily requires interval ≥ 7); `subscription.charged` fires on each successful charge (VERIFIED) | Recurring mandates (cards / UPI Autopay) follow RBI e-mandate rules (pre-debit notifications, limits; UNKNOWN specifics; confirm with Razorpay); KYC for the business account | Per-transaction fees (confirm) |
| **TMDB** (optional) | Movie metadata for the Movie room | Fictional `data/movies.ts` | Only under a **commercial agreement**; server-side proxy + cache; attribution (logo + "This product uses the TMDB API but is not endorsed or certified by TMDB.") | API read token (Secrets Manager) | `TMDB_API_TOKEN` | No | Key exposure if called from the browser | Free use is non-commercial only; commercial use needs a separate agreement and possibly fees (VERIFIED) | No streaming rights (metadata only) | Agreement-dependent |
| **Music provider** (Spotify or other) | "Listen together" | Synthesised demo tracks | **Product/legal decision first** ([08](08_REALTIME_COVERAGE.md) §6) | Client id / secret | `MUSIC_PROVIDER_*` (TBD) | — | — | Spotify: streaming only for **Premium** users; restrictions on commercial use and on mixing/overlapping content; Web Playback SDK requires Premium; Development Mode and extended-access limits (VERIFIED / PARTIALLY VERIFIED as noted in 08 §6) | Likely incompatible with the prototype's shared playback | — |
| **Redis / Valkey** (ElastiCache) | Presence, Socket.IO adapter, rate limits, idempotency keys, BullMQ | none | Managed, TLS, auth | Secrets Manager | `REDIS_URL` | — | Data in transit | Socket.IO Redis adapter documented (PARTIALLY VERIFIED) | — | Node hours |
| **PostgreSQL** (RDS / Aurora) | System of record | none | Multi-AZ, encrypted, PITR backups, IAM or secret-based auth | Secrets Manager | `DATABASE_URL` | — | Access control, backups | — | — | Instance hours |
| **Queue** (BullMQ on Redis, and/or SQS) | Photo processing, notifications, expiry jobs, webhooks | none | Idempotent workers, DLQ | — | `QUEUE_*` | — | Poison messages | — | — | — |
| **Observability** (CloudWatch + OpenTelemetry) | Logs, metrics, traces, alarms | none | OTel SDK in the API; CloudWatch Logs with redaction; dashboards; alarms | IAM | `OTEL_EXPORTER_OTLP_ENDPOINT`, `LOG_LEVEL` | — | PII in logs (red flags, messages, emails) | Not re-fetched (INFERRED) | — | — |
| **Error tracking** (frontend + backend) | Crash reports | none (ErrorBoundary shows a fallback only) | Sentry-like service or CloudWatch RUM; **scrub PII** | DSN (not secret, but configure per environment) | `ERROR_TRACKING_DSN` | — | PII in breadcrumbs | — | — | — |
| **Analytics** | Product metrics | none | Privacy-first, consented, event allow-list (never red flags, messages or DOB) | — | `ANALYTICS_*` | — | DPDP consent | — | — | — |
| **Web push** (P2) | Notifications | none | VAPID keys; service worker (the app has none) | VAPID private key (secret) | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | — | — | Not researched (UNKNOWN) | iOS requires an installed PWA (INFERRED; confirm) | — |
| **AWS Secrets Manager / SSM** | Secrets and config | none | All secrets above; rotation where supported | IAM | — | — | — | — | — | — |
| **AWS WAF** | Edge rate limiting, bot control | none | On CloudFront/ALB | — | — | — | — | — | — | — |
| **GitHub Actions** | CI/CD | none (no workflows) | Lint, typecheck, test, build, audit, deploy via OIDC to AWS (no long-lived keys) | OIDC role | — | — | Supply-chain (pin actions by SHA) | Not re-fetched (INFERRED) | — | — |

## 3. Decisions that block engineering (owner: product / legal)

| Decision | Why it blocks | Recommendation |
|---|---|---|
| Music provider for "listen together" | Spotify's policy and Premium-only streaming ([08](08_REALTIME_COVERAGE.md) §6) | Keep rooms provider-neutral. Decide between original/licensed in-app audio and deep links without shared playback |
| Movie metadata and "watch together" meaning | TMDB is commercial-agreement-only; no streaming rights | Curated list or TMDB agreement; "watch party" coordination only |
| Keep Google sign-in? | Works for Google-hosted college domains (`hd`); must be re-checked per college | Keep for MITS (Google-hosted); make it per-college configurable |
| Liveness vendor and threshold | Rekognition needs Amplify UI + AWS credentials in the client | Rekognition in ap-south-1; threshold chosen with the product owner; retry limit |
| Payment model | Weekly plans via Razorpay Subscriptions vs one-off orders | Subscriptions for recurring; verify RBI e-mandate UX with Razorpay |

## 4. Sources (official, accessed 2026-09-24)

**Amazon Cognito and SES**
- https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html (email OTP requires Essentials + SES; default email limit; SES Region mapping)
- https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html
- https://docs.aws.amazon.com/cognito/latest/developerguide/feature-plans-features-essentials.html
- https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-cognito-passwordless-authentication-low-friction-secure-logins/
- https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html (sandbox limits, per-Region status)

**Amazon Rekognition Face Liveness**
- https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html
- https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness-programming-api.html
- https://ui.docs.amplify.aws/react/connected-components/liveness

**Google**
- https://developers.google.com/identity/gsi/web/guides/verify-google-id-token (`aud`, `iss`, `exp`, `hd`, `email_verified`)

**Razorpay**
- https://razorpay.com/docs/webhooks/validate-test/
- https://razorpay.com/docs/api/payments/subscriptions/create-plan/
- https://razorpay.com/docs/webhooks/subscriptions/

**TMDB**
- https://www.themoviedb.org/api-terms-of-use
- https://www.themoviedb.org/api-for-business

**Spotify**
- https://developer.spotify.com/policy
- https://developer.spotify.com/documentation/web-playback-sdk
- https://developer.spotify.com/blog/2025-04-15-updating-the-criteria-for-web-api-extended-access
- https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security
- https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates

**Socket.IO**
- https://socket.io/docs/v4/using-multiple-nodes/ and https://socket.io/docs/v4/redis-adapter/

**India data protection**
- DPDP Rules, 2025: PIB backgrounder, 17 Nov 2025: https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf (the full Rules PDF on meity.gov.in returned HTTP 403 during this audit)
