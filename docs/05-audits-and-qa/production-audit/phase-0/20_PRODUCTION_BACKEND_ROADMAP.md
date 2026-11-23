# 20 · Target Architecture, Modular Monolith and Production Backend Roadmap

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **Everything in this document is TARGET / PROPOSED. Nothing here exists yet.** "Use PostgreSQL" does not mean a database exists; "use Cognito" does not mean authentication is production-ready (brief §57).

## 1. Target architecture evaluation (brief §48)

| Layer | Candidate from the brief | Verdict | WHY (grounded in this repo) | ALTERNATIVES | TRADE-OFFS |
|---|---|---|---|---|---|
| Frontend | React + TypeScript + Vite | **RECOMMENDED (keep)** | The existing SPA is strict-TS clean (typecheck, lint, build pass), well-factored behind service interfaces, mobile-first and lazy-chunked | — | Needs async/error-state work (G-21) and interface evolution (G-22), not a rewrite |
| Backend | NestJS + TypeScript + Fastify | **RECOMMENDED** | One language across the stack. **Shared types and validation constants** (the onboarding limits, option ids, report reasons and activity kinds already live in TS). NestJS modules map 1:1 to the modular monolith. First-class WebSocket gateways (Socket.IO). OpenAPI generation. Fastify gives low overhead | Express-based NestJS; plain Fastify; Hono; Go / Kotlin services | DI/decorator learning curve; some Nest ecosystem plugins assume Express (uploads don't matter here: presigned S3) |
| API style | REST + OpenAPI | **RECOMMENDED** | The command surface (`AppContextValue`) maps cleanly to resources ([07](07_API_COVERAGE_MATRIX.md)); OpenAPI → generated client types; cacheable GETs | GraphQL (per-field authz complexity; overkill for a mobile SPA); tRPC (no language-neutral contract) | Versioning discipline (`/v1`), pagination conventions |
| Realtime | WebSockets / Socket.IO | **RECOMMENDED** | Rooms map to `duo:{id}` and `user:{id}`; acks for commands; reconnection; Redis adapter for multi-node; the existing `DuoEvent` vocabulary ports directly | API Gateway WebSockets (serverless; room/presence logic by hand); SSE (one-way); AppSync | Stateful connections; sticky sessions only if long-polling is kept ([08](08_REALTIME_COVERAGE.md) §9) |
| Database | PostgreSQL | **RECOMMENDED** | The core invariants are **relational uniqueness and transactions**: one like per pair, one Duo per pair, atomic quota, sealed answers, idempotency ([06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §3) | DynamoDB (pair uniqueness and cross-entity transactions are harder); MongoDB | Needs connection pooling (RDS Proxy or PgBouncer) with many Fargate tasks |
| ORM | Prisma | **RECOMMENDED with conditions** | Type-safe client, migrations, good DX for a small team | Drizzle, Kysely, TypeORM | Conditional updates (`used < allowance`), `SELECT … FOR UPDATE` and feed ranking queries need interactive transactions or raw SQL / views; plan for it |
| Cache / ephemeral | Redis / Valkey | **RECOMMENDED** | Presence (TTL keys), Socket.IO adapter, rate limits, idempotency keys, BullMQ | Memcached (no pub/sub); DynamoDB TTL | One more stateful service; enable replication |
| Jobs | BullMQ and/or AWS queues | **RECOMMENDED: BullMQ first, SQS where AWS events enter** | Photo processing, notification fan-out, invitation expiry, erasure jobs, webhook processing; Redis is already required | SQS + Lambda workers; EventBridge | BullMQ durability depends on Redis persistence; keep jobs idempotent |
| Storage | Amazon S3 | **RECOMMENDED** | Presigned uploads replace `LocalPhotoStore` ([12](12_MEDIA_AND_STORAGE_AUDIT.md)) | Cloudinary / imgix (managed transforms) | Build the resize/moderation worker yourself |
| CDN | CloudFront | **RECOMMENDED** | OAC to private buckets; security headers policy; SPA hosting | Cloudflare | Signed URLs add complexity (decision) |
| Auth | Cognito + Google + Email OTP | **RECOMMENDED with conditions** | Passwordless EMAIL_OTP fits the product's "no passwords" rule. **Requires the Essentials plan and an SES email configuration** (VERIFIED). Google federation covers "Continue with Google". MITS mail is Google-hosted (MX verified), so `hd` can prove membership | Auth0, Clerk, Firebase Auth, custom OTP service | The domain allow-list and `hd` check must be enforced by the API or Cognito Lambda triggers (INFERRED: federation alone doesn't restrict `hd`); limited hosted-UI customisation (the app keeps its own UI via the API) |
| Liveness | Rekognition Face Liveness | **RECOMMENDED** | Available in ap-south-1; session model with server-side results ([10](10_AUTH_AND_VERIFICATION_AUDIT.md) §4) | Indian IDV vendors (e.g. HyperVerge), Persona, Onfido | Browser needs scoped AWS credentials (identity pool); provider-owned UI; per-check cost; biometric data duties |
| Email | Amazon SES | **RECOMMENDED (required by Cognito EMAIL_OTP)** | Same account and Region as Cognito | Postmark, SendGrid (not usable for Cognito's OTP delivery) | Sandbox exit, domain authentication, bounce handling |
| Payments | Razorpay | **RECOMMENDED** | India-first; subscriptions with weekly and monthly periods; UPI Autopay | Cashfree, PayU, Stripe (India constraints) | RBI e-mandate UX; webhook infrastructure |
| Hosting | ECS / Fargate | **RECOMMENDED** | Long-lived WebSocket connections + workers without managing servers | App Runner (confirm WebSocket support), EKS (overkill), Lambda (poor fit for sockets) | NAT and ALB fixed costs |
| Monitoring | CloudWatch + OpenTelemetry | **RECOMMENDED** | Native to AWS; OTel keeps vendor choice open | Datadog, Grafana Cloud, New Relic | Dashboards and alarms must be built |
| CI/CD | GitHub Actions | **RECOMMENDED** | The repo is on GitHub; OIDC to AWS, no static keys | GitLab CI, CodePipeline | Pin actions by SHA |
| IaC | (not in the brief) | **ADD: AWS CDK (TypeScript)** | Same language as the app; reviewable infra | Terraform (better if multi-cloud) | Pick one; don't click-ops production |
| Error tracking | (not in the brief) | **ADD** (Sentry or CloudWatch RUM) | The ErrorBoundary currently swallows crashes silently | — | PII scrubbing required |

## 2. Modular monolith evaluation (brief §49)

| Criterion | Modular monolith | Microservices | Verdict |
|---|---|---|---|
| Development speed | One repo, one deploy, shared types; fastest for a small team | Per-service scaffolding, contracts, pipelines | **Monolith** |
| Consistency | In-process transactions across likes, quota and Duo creation | Sagas and eventual consistency for the core match flow | **Monolith** (the match transaction spans three modules) |
| Transactions | Single Postgres transaction for like → quota → match → outbox | Distributed transactions or compensations | **Monolith** |
| Team complexity | Module boundaries enforced by lint rules / Nest modules | Requires platform maturity | **Monolith** |
| Deployment simplicity | Two deployables from one codebase: **api** (HTTP + WebSocket) and **worker** | Many | **Monolith** |
| Scaling | Scale api tasks horizontally (stateless + Redis); scale workers independently | Fine-grained | Sufficient for a campus-scale launch |
| Realtime needs | Gateway in the api process shares auth and authz code; Redis adapter for fan-out | Separate realtime service | **Monolith**, with the option to split the gateway later |
| Future extraction | Clear module seams (outbox events, no cross-module DB access) allow later extraction (e.g. realtime, media workers) | — | Designed in from the start |

**Decision: a modular monolith is appropriate.** Recommended: **18 modules**, 16 domain + 2 platform, plus shared libraries (config, database, cache, queue, audit, observability, errors).

| # | Module | Responsibilities | Owns entities | Depends on | Exposes |
|---|---|---|---|---|---|
| 1 | `auth` | Cognito flows (EMAIL_OTP, Google), sessions/cookies, JWT verification, logout, CSRF | AuthIdentity | users, colleges, verification | A1–A7; auth guard |
| 2 | `users` | Account lifecycle, status (suspend/ban), settings, consents, data requests, deletion/export | User, UserSettings, Consent, DataRequest | — | U1–U5 |
| 3 | `colleges` | Tenancy: colleges, domain allow-list | College, CollegeDomain | — | C1, AD8 |
| 4 | `verification` | College-email and Google-`hd` records; liveness sessions (Rekognition); badge derivation | Verification | colleges | V1–V3 |
| 5 | `profiles` | Onboarding submission, validation (all 16 steps), usernames, public/private DTOs, red flags (owner-only) | Profile, ProfilePrompt, ProfileSelection, PrivateRedFlag | media, verification | PR1–PR6 |
| 6 | `media` | Presigned uploads, processing, moderation, variants, photo ordering | MediaAsset, ProfilePhoto | — | M1–M4 |
| 7 | `discovery` | Eligibility, filters, hidden ranking, cursors, passes, undo | DiscoveryPreference, Pass | profiles, moderation (blocks) | D1–D4 |
| 8 | `matching` | Likes, quota periods, mutual match + Duo creation (one transaction), likes received, unmatch | Like, QuotaPeriod (+ creates Duo) | payments (entitlement), duos, moderation | L1–L3, MA1–MA2 |
| 9 | `duos` | Duo aggregate, membership, rooms state, media state, queue, invitations, presence (Redis) | Duo, DuoMember, DuoInvitation, MusicQueueItem, TrackReaction, DuoMediaState | realtime | DU1–DU11 |
| 10 | `messaging` | Messages, reactions, read state, idempotency | DuoMessage, MessageReaction | duos | MS1–MS4 |
| 11 | `activities` | Runs, sealed answers, reveal, **moments** (the only creator of SharedMoment, together with room reactions via `duos`) | ActivityRun, ActivityAnswer, SharedMoment | duos | AC1–AC5, MO1–MO2 |
| 12 | `confessions` | Wall, loves, validation, moderation hooks | Confession, ConfessionLove | moderation | CF1–CF4 |
| 13 | `moderation` | Reports, blocks (enforcement helpers used by every module), cases, actions | Report, Block, ModerationCase, ModerationAction | users | R1, B1–B3 |
| 14 | `notifications` | Outbox dispatch, in-app feed, email (SES), push (P2), preferences, dedupe | Notification, PushSubscription | users | N1–N3 |
| 15 | `payments` | Plans, Razorpay checkout/verify/webhooks, subscriptions, entitlements | Plan, Subscription, Payment, Entitlement, WebhookEvent | users | PY1–PY6 |
| 16 | `admin` | Back-office APIs, RBAC, audit views | AdminUser/roles (+ reads others) | all (read), moderation, payments | AD1–AD8 |
| 17 | `realtime` (platform) | Socket.IO gateway, handshake auth, room authz, Redis adapter, event emit from outbox | — (presence keys in Redis) | auth, duos | socket events ([08](08_REALTIME_COVERAGE.md) §8) |
| 18 | `health` (platform) | Liveness/readiness, dependency checks | — | database, cache | H1–H2 |

**Module rules:**
- A module reads and writes only its own tables.
- Cross-module calls go through exported services; asynchronous effects go through the **outbox**.
- Block enforcement is a shared policy (`moderation.canInteract(a, b)`) used by discovery, matching, duos, messaging and confessions.

```mermaid
flowchart LR
  auth --> users
  auth --> colleges
  auth --> verification
  verification --> colleges
  profiles --> media
  profiles --> verification
  discovery --> profiles
  discovery --> moderation
  matching --> discovery
  matching --> payments
  matching --> duos
  matching --> moderation
  duos --> realtime
  messaging --> duos
  messaging --> moderation
  activities --> duos
  confessions --> moderation
  notifications --> users
  admin --> moderation
  admin --> payments
  admin --> users
  realtime --> auth
```

## 3. Phased implementation sequence (brief §50, refined from the audit)

**Refinements vs the brief's example sequence, and why:**
1. **Phase 4 "frontend contracts" is inserted before auth.** The audit found sync and prototype-shaped interfaces, no async/error states and fake loaders (G-21, G-22). Swapping implementations first would break screens.
2. **Media comes before profiles.** Onboarding requires 2–6 photos, so profile submission (PR3) depends on uploads.
3. **Safety core moves up to Phase 12**, before realtime and chat. Blocks and reports must exist before two real users can message each other.
4. **Payments come late** (Phase 20) but **server entitlements come early** (Phase 11). Launch can be Free-only; spoofing must be impossible from day one.
5. **Privacy and compliance is its own phase** (22) but threads through earlier phases (consent at sign-up, red-flag handling in profiles).

| Phase | Name | Goal | Key deliverables | Exit criteria (proof) | Depends on | Gaps closed |
|---|---|---|---|---|---|---|
| **1** | **Backend foundation** | A running, tested, observable empty service | Monorepo layout (`frontend/`, `backend/`, `packages/shared`); NestJS + Fastify skeleton; config validation; error contract (problem+json); OpenAPI; health; logging with redaction; Vitest in both apps; CI (lint, typecheck, test, build, audit, secret scan); commit the current working tree first (R-20) | CI green on PRs; `GET /health/ready` in dev; OpenAPI published | — | G-16 (part), G-17 (start), G-24 (start) |
| 2 | Database | Schema baseline and migrations | PostgreSQL (local Docker, RDS in dev); Prisma; core tables (College, CollegeDomain, User, AuditLog, OutboxEvent, IdempotencyKey); migration workflow; backups | Migrations apply cleanly in CI and dev; restore drill documented | 1 | G-01 (start), G-31 (part) |
| 3 | Config, environments, secrets | Reproducible environments | IaC (CDK) for dev/staging; Secrets Manager; GitHub OIDC deploys; CloudFront + S3 hosting of the SPA; security headers | One-command deploy to dev; no static keys; CSP live | 1–2 | G-16, G-30 (headers) |
| 4 | Frontend contracts | Make the UI backend-ready without changing the design | `ApiClient` (auth cookies, retries, problem+json); async `ProfileRepository` / `MediaService` / session service shapes; request states (loading, error, unauthorized, offline); remove `useSimulatedLoad`; typed clients generated from OpenAPI; dev-only adapters behind flags | Every screen renders loading, error and unauthorized states against a stub server | 1 | G-21, G-22 |
| 5 | Auth | Real sessions | Cognito (Essentials) EMAIL_OTP via SES (production access requested early; it has lead time); A1–A7; BFF cookies + CSRF; rate limits; session bootstrap (U1); logout | E2E: a real email code signs in; probe 1 fails (no session → 401) | 2–4 | G-02, G-03 (part), G-25 (OTP) |
| 6 | College verification | Membership proven server-side | CollegeDomain allow-list; Google sign-in with `hd` + `email_verified` verification; Verification rows; delete the simulated Google popup | Non-allowed domain rejected server-side; Google account without `hd` rejected | 5 | G-04 |
| 7 | Liveness | Human verification | Rekognition sessions (V2/V3); Amplify `FaceLivenessDetector`; thresholds; attempt limits; artefact retention | A passed Verification row exists before profile creation is allowed | 5 | G-05 |
| 8 | Media | Real photos | Presigned uploads, worker processing (EXIF strip, variants), moderation, CDN; remove demo photos | Uploaded photo appears via the CDN only after approval | 3, 5 | G-11 |
| 9 | Profiles and onboarding | Server-validated profiles | PR1–PR6; all 16 step rules server-side; age ≥ 18; private red flags (separate table, encrypted text); public/private DTOs + contract tests; usernames unique | Probe 2 equivalent: no red flags in any non-owner response; onboarding without verification returns 403 | 6–8 | G-03, G-12, G-14, G-37 (part) |
| 10 | Discovery | Real people | D1–D4; eligibility; filters; hidden ranking; cursors; remove bundled profiles and `likesUser` | Two real test users see each other; no bundled data in the production bundle | 9 | G-08, G-28, G-27 (after decision) |
| 11 | Likes, quota and matching | Server-authoritative core loop | L1–L3, MA1; one transaction for like, quota, mutual check and Duo; entitlements read-only (Free/granted); Plan page can no longer self-upgrade | Concurrency tests pass; probe 3 edits have no effect | 10 | G-06, G-07 |
| 12 | Matches list and safety core | Safe to connect people | MA1/MA2; R1, B1–B3 enforced across discovery, matching and Duos; minimal moderation queue and actions (AD1–AD4); suspension enforcement | Block both-ways test suite passes; a report creates a case | 11 | G-09 |
| 13 | Realtime foundation | Live Duo channel | Socket.IO gateway, handshake auth, room authz, Redis adapter, presence, resync contract; `SocketDuoSync` behind `DuoSync`; delete the simulated partner | Two browsers see presence and events; reconnect resync works | 12 | G-19, G-10 (part) |
| 14 | Duo chat | Real conversations | MS1–MS4; idempotent sends; `seq` ordering; typing; read receipts honouring the setting | No duplicates under retry; ordering stable | 13 | G-10 |
| 15 | Duo activities | Fair games | AC1–AC5; sealed answers; reveal; moments server-created; two-truths authored by the real partner | No answer visible before both lock (contract test) | 13 | G-20 |
| 16 | Duo rooms and media | Rooms with a real partner | DU1–DU11; invitations with expiry; media state sync; provider decision implemented (or rooms flagged) | Decision recorded; rooms pass two-user E2E | 13, decision G-29 | G-29 |
| 17 | Shared moments and Duo lifecycle | History and endings | MO1/MO2; unmatch/block content policy (wipe + legal hold); `duo:ended` | Unmatch removes content for both except held cases | 15–16 | G-10 (complete) |
| 18 | Confessions | Safe wall (or flag off) | CF1–CF4; server validation; rate limits; moderation; author privacy; product decision on pseudonymity | Abuse tests; author id never serialised | 12 | G-15 |
| 19 | Notifications and settings | Users hear about things | Outbox dispatcher; in-app feed + badges; SES transactional email; preferences applied; incognito and read receipts implemented or hidden | Preference-respecting notification tests | 13–18 | G-23, G-26 |
| 20 | Payments | Charge for Crush+ | Razorpay plans and subscriptions, checkout, verify, webhooks, entitlement state machine, cancellations, refunds | Signed-webhook tests; entitlement only from verified state | 11 | G-18 |
| 21 | Admin | Operable product | Admin UI + RBAC + audit; user, content and entitlement tools; college/domain management | Every admin action audited | 12, 20 | G-32 |
| 22 | Privacy and compliance | DPDP readiness | Production privacy notice and consent (versioned), rights requests (90-day SLA tracking), deletion/export jobs, retention jobs, grievance/contact page, counsel sign-off | Legal sign-off; deletion E2E | 5–21 | G-13, G-31 |
| 23 | Tests, security, observability hardening | Launch quality | Port scratchpad E2E into Playwright; authz matrix; load tests (k6); pen test; dashboards and alarms; dependency upgrades; remove prototype code (Splash, simulations, dev tools) | All DoD test items green; no P0/P1 open | all | G-17, G-24, G-35, G-39, G-40 |
| 24 | Staging and production | Launch | Staging parity, data migration plan (none from prototype), runbooks, on-call, rollout (campus beta → full) | Reproducible deploy from a tag; rollback tested | 23 | DoD |

```mermaid
flowchart LR
  P1["1 Backend foundation"] --> P2["2 Database"]
  P1 --> P3["3 Config, envs, secrets"]
  P1 --> P4["4 Frontend contracts"]
  P2 --> P5["5 Auth"]
  P3 --> P5
  P4 --> P5
  P5 --> P6["6 College verification"]
  P5 --> P7["7 Liveness"]
  P5 --> P8["8 Media"]
  P6 --> P9["9 Profiles and onboarding"]
  P7 --> P9
  P8 --> P9
  P9 --> P10["10 Discovery"]
  P10 --> P11["11 Likes, quota, matching"]
  P11 --> P12["12 Matches and safety core"]
  P12 --> P13["13 Realtime foundation"]
  P13 --> P14["14 Duo chat"]
  P13 --> P15["15 Duo activities"]
  P15 --> P16["16 Duo rooms and media"]
  P16 --> P17["17 Moments and Duo lifecycle"]
  P12 --> P18["18 Confessions"]
  P14 --> P19["19 Notifications and settings"]
  P17 --> P19
  P18 --> P19
  P11 --> P20["20 Payments"]
  P12 --> P21["21 Admin"]
  P20 --> P21
  P19 --> P22["22 Privacy and compliance"]
  P21 --> P22
  P22 --> P23["23 Hardening"]
  P23 --> P24["24 Staging and production"]
```

The arrows show dependency order only. No schedule or effort was estimated in Phase 0. Phases on independent branches (e.g. 18 Confessions, 20 Payments) can run in parallel with the Duo work.

**Recommended next phase: Phase 1 — Backend Foundation.**
