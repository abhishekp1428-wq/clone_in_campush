# Campus Crush — Phase 0 Complete System Reconnaissance

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> **Audit date:** 2026-09-24.
> **Repository:** `Campus Crush` (git root). The only application is `frontend/`.
> **Snapshot:** branch `main`, commit `acd80f9` + an uncommitted working tree (77 modified, 4 untracked files).
> **Status of this phase:** audit and documentation only. No application code, dependencies, lockfiles, configuration, environment files, schema or deployment settings were modified. `npm run build` regenerated the gitignored `dist/` folder.
> **Labels:** VERIFIED · PARTIALLY VERIFIED · INFERRED · UNKNOWN · MISSING · STALE · MOCKED (definitions in [00](00_EXECUTIVE_SUMMARY.md#evidence-labels)). **CURRENT** = what exists. **TARGET / PROPOSED** = recommendation, not implemented.

---

## 1. Executive Summary

Campus Crush is a high-quality **frontend-only prototype** of a campus dating app for MITS Gwalior:
- Discover → Match → Duo (7 rooms, 10 activities, moments), a Confessions wall, a 16-step onboarding and a public landing page.
- React 18 + TypeScript (strict) + Vite 8; typecheck, lint and build pass.

**It is NOT production-ready:**
- There is no backend, API, database, realtime transport, payment, notification, moderation, test suite, CI/CD or hosting.
- Every "other person" is bundled fiction, and the Duo partner is a deterministic script.
- The trust rules live only in the browser: verification, matching, quota/entitlements, blocking, reporting and red-flag privacy.

Three probes **VERIFIED** exploitable gaps:
1. Onboarding without verification.
2. Red flags stored in plaintext locally.
3. Self-granted Crush+ with 9999 likes; plan switching also refills likes.

**Numbers:**
- 30 major features and 81 user-facing capabilities traced.
- 13 service interfaces.
- 26 mock/local production risks.
- 40 gaps (P0 16, P1 16, P2 5, P3 3).
- 20 of 23 pages incomplete for production.
- 18 recommended backend modules.
- **Next: Phase 1 — Backend Foundation.**

Details: [00_EXECUTIVE_SUMMARY.md](00_EXECUTIVE_SUMMARY.md).

## 2. Current System Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser only (CURRENT, VERIFIED)"]
    IDX["index.html → main.tsx"] --> APP["App: AppProvider → MotionConfig → BrowserRouter → Surface"]
    APP -->|"'/' and not onboarded"| LAND["Landing (lazy chunk)"]
    APP -->|"otherwise"| SCR["MobileFrame → AppScreens (lazy): 22 routes"]
    SCR --> CTX["AppProvider (1,015 lines): ~53 commands, simulated-partner timer"]
    CTX --> RULES["Pure rules: state/social.ts, state/duo/*"]
    CTX --> SVC["services/index.ts → Mock*/Local* (13 interfaces)"]
    SVC --> DATA["Bundled data: 14 profiles, confessions, music, movies, partner scripts"]
    CTX --> LS[("localStorage: 5 keys")]
  end
  SVC -.->|"images only"| EXT["i.pravatar.cc, picsum.photos"]
```

- **Session:** none. "Signed in" = `onboardingComplete` in localStorage.
- **Network:** 0 API calls, 0 env vars.

See [01](01_REPOSITORY_INVENTORY.md) §7 and [22](22_DATA_FLOW_DIAGRAMS.md) §12.

## 3. Repository Inventory

- **Size:** 288 files (284 tracked + 4 untracked). `frontend/src` has 266 files and 33,890 lines: components 100 files / 13,278 lines; pages 23 / 5,008; state 10 / 3,006; landing 34 / 3,005; lib 23 / 2,660; data 8 / 2,128; services 30 / 1,886.
- **Missing:** backend, schema, IaC, containers, CI, tests, env files.
- **Git:** one commit. The latest round of work is uncommitted (risk R-20).
- **Clean checks:** no secrets; no Base44 remnants; no orphan files.

→ [01_REPOSITORY_INVENTORY.md](01_REPOSITORY_INVENTORY.md)

## 4. Current User Journey (CURRENT, VERIFIED)

1. **Visitor at `/`:** landing page → "Join" (`/signup`) or "Log in" (`/login`).
2. **Sign-up:**
   - college email (client suffix check) → OTP (`123456`, checked in the browser), **or** a simulated Google chooser;
   - "Verified" → human check (mock, always passes) → the account opens locally → `/onboarding`.
3. **Onboarding:** intro → 16 steps (draft saved locally) → preview → confirm (`completeOnboarding`) → celebration → plan pick (free, refills likes) → Discover.
4. **Discover:** 14 bundled students, like/pass/undo. A like on a profile with `likesUser` → Match Moment → Duo.
5. **Matches:** "People who like you" rail + sections.
6. **Duo:** home, chat, 6 rooms, 10 activities, invitations, moments. The partner is simulated.
7. **Confessions:** seed wall + own posts.
8. **Profile / Settings:** edit profile, preferences, plan, blocked list, log out (local snapshot), resets.
9. **Bypass:** `/onboarding` is reachable directly by anyone (probe 1).

→ [02](02_PAGE_AND_ROUTE_COVERAGE.md), [10](10_AUTH_AND_VERIFICATION_AUDIT.md) §1, [22](22_DATA_FLOW_DIAGRAMS.md) §1–2

## 5. Complete Route / Page Inventory

22 route patterns:
- **Public:** `/`, `/welcome`, `/login`, `/signup`, `/onboarding`, `/help`, `/privacy`, `/guidelines`, `*`.
- **Behind the onboarding flag:** `/discover`, `/matches`, `/confessions`, `/profile`, `/edit-profile`, `/settings`, `/preferences`, `/plan`, `/duo/:duoId` (+ `chat`, `moments`, `room/:room`, `play/:activity`).

Also counted:
- 23 page-level screens (landing surface included; Splash is dead);
- 21 overlays, sheets and sub-flows;
- 16 onboarding steps.

The full coverage tables (access, data, states, tests, status), the error/state matrix and the No-Page-Left-Behind matrix give this result: **20 INCOMPLETE, 2 COMPLETE (Guidelines static, 404), 1 DEAD (Splash)**.

→ [02_PAGE_AND_ROUTE_COVERAGE.md](02_PAGE_AND_ROUTE_COVERAGE.md)

## 6. Feature Coverage

| Classification | Features (of 30) |
|---|---|
| REAL | 0 |
| MOCKED (core behaviour simulated) | Sign-up OTP, Google, liveness, login, username, discovery data, profile detail, matching, likes-you, Duo home, chat, activities, invitations/presence (13) |
| LOCAL (real logic, browser persistence) | Onboarding, photos, quota, preferences, matches list, moments, confessions, safety, profile/edit, logout (10) |
| MISSING / placebo | Payments/entitlements; settings toggles (2) |
| Static / demo | Landing, welcome, reading pages + 404, music and movie demo media (5) |

→ [03_FEATURE_COVERAGE_MATRIX.md](03_FEATURE_COVERAGE_MATRIX.md)

## 7. Current Service Architecture

13 interfaces wired in `services/index.ts`:

| Interface | Implementation | Verdict |
|---|---|---|
| `AuthService` | `LocalAuthService` | **Redesign** |
| `OtpService` | `MockOtpService` | Evolve |
| `GoogleAuthService` | `MockGoogleAuthService` | **Redesign** |
| `CollegeVerificationService` | `DomainCollegeVerificationService` | Hint only |
| `LivenessService` | `MockLivenessService` | **Redesign** |
| `ProfileRepository` | `LocalProfileRepository` | Async + paged |
| `PhotoStore` | `LocalPhotoStore` | → `MediaService` |
| `UsernameService` | `LocalUsernameService` | Keep |
| `ConfessionService` | `LocalConfessionService` | Keep (small changes) |
| `DuoSync` | `LocalDuoSync` | Keep |
| `DuoPartnerService` | `MockDuoPartnerService` | **Delete** |
| `MusicService` | `MockMusicService` | Keep |
| `MovieService` | `MockMovieService` | Split metadata and playback |

**Twelve new client services are needed** for business state that has no service boundary today: likes, discovery, Duos, messages, activities, safety, billing and others. The frontend needs **no rewrite**; the migration cost sits in `AppProvider` and in async/error states.

→ [05_SERVICE_ADAPTER_AUDIT.md](05_SERVICE_ADAPTER_AUDIT.md)

## 8. Mock / Local / Stale Dependency Audit

56 classified occurrences:

| Class | Count |
|---|---:|
| PRODUCTION RISK | **26** |
| PROTOTYPE LOGIC | 10 |
| UI DEMO | 11 |
| LEGITIMATE STATIC CONTENT | 5 |
| STALE | 3 |
| DEAD | 1 |

Other results:
- **localStorage:** 5 keys, 3 of them holding sensitive data.
- **Single-campus assumption:** 20+ references to `mitsgwl.ac.in` / MITS Gwalior.
- **Production mock elimination checklist:** 24 items.

→ [04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) (checklist in §7, summarised in Appendix B)

## 9. Authentication & Verification

**Auth is entirely MOCKED/LOCAL (VERIFIED):**
- fixed OTP checked client-side;
- no expiry enforcement, attempt caps or sessions;
- account restore by email string;
- router-state hand-off trusted as proof;
- guard = localStorage flag.

**College verification:** a client-side suffix check. The college's mail is **Google-hosted** (MX → `aspmx.l.google.com`, VERIFIED 2026-09-24), so Google `hd` verification is viable.

**Liveness:** always passes; nothing records a result.

**TARGET:**
- Cognito (Essentials) passwordless EMAIL_OTP + SES production access (both required, VERIFIED);
- BFF httpOnly cookies;
- Google ID-token checks (`aud`, `iss`, `exp`, `email_verified`, `hd`);
- Rekognition Face Liveness session flow (ap-south-1 supported).

→ [10_AUTH_AND_VERIFICATION_AUDIT.md](10_AUTH_AND_VERIFICATION_AUDIT.md)

## 10. Profile & Onboarding

The 16 real steps are: name + @username · DOB · identity · College & course · based · intent · interests · vibes · rhythm · **red flags (private)** · hangout · prompt 1 · prompt 2 · photos · bio · preview. This differs from the brief's conceptual list: Program and Year are merged into "College & course", and "Where are you based?" is added.

- All validation is client-side (54 business rules extracted).
- **Red flags** never render to others, but they sit in plaintext in 3 localStorage keys.
- TARGET uses separate `PublicProfile` and `PrivateProfile` models, a `PrivateRedFlag` table with owner-only access, and contract tests.

→ [02](02_PAGE_AND_ROUTE_COVERAGE.md) §6, [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §4–6

## 11. Discovery & Matching

**Discover:**
- Candidates are 14 bundled profiles.
- Order is a hidden relevance score + a stable hash; there is no randomness.
- Filtering and exclusion are client-side; there is no pagination.

**Matching:**
- Decided by the static `likesUser` flag.
- The Duo is created locally with id `duo-{profileId}`.

**Quota:**
- Client-side, and editable.
- Plan switching refills it.

Discover must remain the **only** people-discovery mechanism (no Explore or search API). TARGET: server feed, then one transaction for like + quota + mutual check + Duo with unique constraints.

→ [03](03_FEATURE_COVERAGE_MATRIX.md) §2–5, [13](13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md)

## 12. Duo & Realtime

No transport exists. `LocalDuoSync` is an in-tab bus fed by a deterministic simulated partner, so select → lock → countdown → reveal → reaction is **frontend-only**.

- **Moments:** 12 moment-creating events identified.
- **TARGET:** Socket.IO with rooms `duo:{id}` and `user:{id}`; 22 events; server-sealed answers; server-created moments; media state with versions; REST resync on reconnect.
- **Provider constraints:** Spotify limits streaming to Premium and restricts commercial use and mixing; TMDB needs a commercial agreement; no streaming rights exist. **Product and legal decisions are required.**

→ [08_REALTIME_COVERAGE.md](08_REALTIME_COVERAGE.md)

## 13. Media

**CURRENT:**
- Canvas re-encode to JPEG ≤ 1080 px; EXIF dropped.
- Data URLs in localStorage.
- Stock faces from pravatar/picsum.
- "Add a demo photo" allows a user to wear a stranger's face.

**TARGET:** S3 presigned POST → worker (validate, strip, variants, moderation) → CloudFront OAC.

→ [12_MEDIA_AND_STORAGE_AUDIT.md](12_MEDIA_AND_STORAGE_AUDIT.md)

## 14. Notifications

**None exist.** There are toasts only, and the preference toggles are placebo.

**TARGET:**
- Outbox → dispatcher → in-app feed and socket;
- SES transactional and security email;
- web push later (P2);
- no new tab (Matches badges instead).

→ [14_NOTIFICATIONS_AUDIT.md](14_NOTIFICATIONS_AUDIT.md)

## 15. Payments

**None.** The frontend can mark itself Crush+ (VERIFIED two ways).

**TARGET:**
- Razorpay Subscriptions (weekly and monthly periods supported);
- server-side signature verification;
- webhooks verified over the raw body;
- an event-id dedupe and entitlement state machine;
- cancellation, refund, failure and expiry handling.

→ [13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md](13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md)

## 16. Safety & Moderation

- **Reports:** discarded.
- **Blocks:** local and one-sided; Confessions ignore them.
- **Missing entirely:** account restrictions, moderation queue and admin.

**TARGET:**
- `/v1/reports` and `/v1/blocks` enforced both ways in every query and socket;
- moderation cases and actions;
- admin RBAC and audit.

→ [03](03_FEATURE_COVERAGE_MATRIX.md) §6, [22](22_DATA_FLOW_DIAGRAMS.md) §10

## 17. Database Blueprint

43 PROPOSED entities (PostgreSQL + Prisma), derived from the actual types:
- Match and Duo merged.
- Option lists stay constants plus a `ProfileSelection` table.
- `PrivateRedFlag` kept separate.
- Presence in Redis.
- Per-user sealed `ActivityAnswer`.

Uniqueness constraints close the prototype's race conditions.

→ [06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md)

## 18. API Blueprint

- **Existing API calls:** none.
- **Proposed:** 83 REST endpoint ids under `/v1` (auth, me, colleges, verification, profiles, media, discovery, likes, matches, duos, messages, activities, moments, confessions, reports/blocks, notifications, payments, admin, health).
- **Contract:** problem+json errors; idempotency keys; cursor pagination.
- **Deliberately not built:** people search, score endpoints, client entitlement writes.

→ [07_API_COVERAGE_MATRIX.md](07_API_COVERAGE_MATRIX.md)

## 19. External Integrations

**Current runtime externals:** pravatar and picsum (images) only.

**Target providers:**
- Cognito, SES, Google, Rekognition, S3, CloudFront, Razorpay;
- TMDB (agreement) and a music provider (decision pending);
- Redis, RDS, CloudWatch/OTel, Secrets Manager, WAF, GitHub Actions.

Each is documented with credentials (names only), webhooks, limits and official sources.

→ [09_EXTERNAL_INTEGRATION_MATRIX.md](09_EXTERNAL_INTEGRATION_MATRIX.md)

## 20. Security Findings

- **0 secrets** in the tree or history.
- **30 findings**, including 7 Critical if shipped: client OTP, flag guard, verification bypass, local account restore, entitlement spoofing, Duo authorization, safety enforcement.
- Other notable findings:
  - sensitive data in localStorage;
  - `likesUser` leakage;
  - no CSP or headers;
  - 2 moderate react-router advisories (low exploitability today, INFERRED);
  - Confessions pseudonymity;
  - hostel-location disclosure;
  - self-declared age.
- **DPDP facts (VERIFIED):**
  - Rules notified 14 Nov 2025, with an 18-month phase-in;
  - breach notice to affected individuals without delay;
  - a displayed contact/DPO;
  - 90-day rights responses;
  - penalties up to ₹250 crore.
- **UNKNOWN:** the Board breach timeline and the IT intermediary-rule obligations. Counsel must review.

→ [11_SECURITY_AUDIT.md](11_SECURITY_AUDIT.md)

## 21. Testing Gaps

- **Tests in the repo:** zero. `npm run test` fails with "Missing script". There is no test framework.
- **Development suites:** exist outside version control only.
- **Untested critical areas:** everything the brief lists (auth, quota, matching, payments, Duo state, blocking, permissions, red-flag privacy, message idempotency).

→ [15_TESTING_AND_QA_AUDIT.md](15_TESTING_AND_QA_AUDIT.md)

## 22. Infrastructure / DevOps

- **CURRENT:** none (local Vite only).
- **TARGET:**
  - AWS ap-south-1: CloudFront/S3 SPA, ALB, ECS Fargate (api + worker), RDS PostgreSQL, ElastiCache, S3 media, Cognito, SES, Rekognition, Secrets Manager, WAF, CloudWatch/OTel;
  - CDK IaC; GitHub Actions with OIDC;
  - local, dev, staging and prod environments.

→ [16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md](16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md)

## 23. Environment / Secrets

- **CURRENT:** no env files and no config module.
- **TARGET:**
  - 9 public `VITE_*` variables;
  - about 40 backend variables, with secrets in AWS Secrets Manager (DB, Redis, Razorpay key and webhook secrets, signing keys, TMDB token, CDN private key, VAPID private key);
  - per-environment differences documented.

→ [17_ENVIRONMENT_AND_SECRET_AUDIT.md](17_ENVIRONMENT_AND_SECRET_AUDIT.md)

## 24. Dead Code / Technical Debt

- **Dead:** the Splash route.
- **Stale:** legacy migrations and the legacy password field.
- **Prototype-only:** simulation code, reset tools, `useSimulatedLoad`.
- **Debt:**
  - `AppProvider` god-provider;
  - a mixed Duo aggregate;
  - viewer-relative runs;
  - sync interfaces;
  - no tests;
  - uncommitted work.
- **Dependencies:** no unused runtime dependencies; `baseline-browser-mapping` is redundant. Majors are behind for react-router 7 (fixes the advisories), React 19 and Tailwind 4.
- **Base44:** REMOVED.

→ [18_TECHNICAL_DEBT_AND_DEAD_CODE.md](18_TECHNICAL_DEBT_AND_DEAD_CODE.md)

## 25. Production Gaps

| Priority | Count | IDs |
|---|---:|---|
| P0 | 16 | G-01 to G-16 (14 are security/privacy/safety/legal exposures) |
| P1 | 16 | G-17 to G-32 |
| P2 | 5 | G-33 to G-37 |
| P3 | 3 | G-38 to G-40 |

**P0:**
- no backend;
- simulated auth;
- verification bypass;
- client college check;
- mock liveness;
- spoofable entitlements/quota;
- fake matching;
- bundled people;
- unenforced safety;
- device-only Duos/messages;
- local photos + demo faces;
- plaintext sensitive data;
- no DPDP flows;
- client-only age gate;
- unmoderated Confessions;
- no infrastructure.

→ [19_GAP_ANALYSIS.md](19_GAP_ANALYSIS.md)

## 26. Risk Register

20 risks with severity, evidence, impact, mitigation and phase. The Critical ones are:
- authentication bypass (R-01);
- authorization/IDOR (R-02);
- payment spoofing (R-07);
- privacy leaks through APIs (R-09);
- red-flag exposure (R-10).

→ [19_GAP_ANALYSIS.md](19_GAP_ANALYSIS.md) §3

## 27. Target Architecture

**Recommended (conditions noted in [20](20_PRODUCTION_BACKEND_ROADMAP.md) §1):**
- React/Vite (keep);
- **NestJS + Fastify modular monolith** (REST + OpenAPI, Socket.IO);
- PostgreSQL + Prisma (raw SQL where needed);
- Redis/Valkey; BullMQ;
- S3 + CloudFront;
- Cognito (Essentials) + Google + EMAIL_OTP via SES;
- Rekognition Face Liveness;
- Razorpay;
- ECS Fargate;
- CloudWatch + OTel;
- GitHub Actions;
- plus CDK IaC and error tracking.

**Modules:** 18 in total, with 2 deployables (api, worker).
- **Domain:** auth, users, colleges, verification, profiles, media, discovery, matching, duos, messaging, activities, confessions, moderation, notifications, payments, admin.
- **Platform:** realtime, health.

→ [20_PRODUCTION_BACKEND_ROADMAP.md](20_PRODUCTION_BACKEND_ROADMAP.md)

## 28. Recommended Implementation Sequence

The sequence refines the brief's list. Phase 4 "Frontend contracts" is inserted, media moves before profiles, safety comes before chat, server entitlements come early and payments late.

1. Backend foundation
2. Database
3. Config/environments/secrets
4. Frontend contracts
5. Auth
6. College verification
7. Liveness
8. Media
9. Profiles & onboarding
10. Discovery
11. Likes, quota & matching
12. Matches & safety core
13. Realtime foundation
14. Duo chat
15. Duo activities
16. Duo rooms & media
17. Moments & Duo lifecycle
18. Confessions
19. Notifications & settings
20. Payments
21. Admin
22. Privacy & compliance
23. Hardening (tests, security, observability, cleanup)
24. Staging & production

**Next: Phase 1 — Backend Foundation.** Commit the current working tree first.

→ [20](20_PRODUCTION_BACKEND_ROADMAP.md) §3

## 29. Master Traceability Matrix

81 user-facing capabilities × 15 columns (feature, page, component, state, service, current implementation and data source, required API, module, entity, realtime, provider, security requirement, tests, status).

| Status | Count |
|---|---:|
| MOCKED | 33 |
| LOCAL | 25 |
| PARTIAL | 9 |
| MISSING | 10 |
| STATIC / COMPLETE | 4 |

→ [21_MASTER_TRACEABILITY_MATRIX.md](21_MASTER_TRACEABILITY_MATRIX.md)

## 30. Definition of Done

Campus Crush is **NOT production-ready**. It becomes "production complete" only when **every** item below is true and evidenced (a test, dashboard or document link). Current status for each is **NOT MET**.

| # | Condition (brief §56) | Acceptance evidence |
|---|---|---|
| 1 | Every production page is connected to real data | No page reads bundled data or localStorage domain state. [02](02_PAGE_AND_ROUTE_COVERAGE.md) §9 all COMPLETE |
| 2 | Every required API exists | The OpenAPI spec covers [07](07_API_COVERAGE_MATRIX.md) §3 (or documented deviations); contract tests pass |
| 3 | Every required DB entity exists | Migrations for [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §3 applied in staging and prod |
| 4 | No production mock service remains | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §7 checklist fully ticked; the production bundle contains no `Mock*` classes or demo data |
| 5 | No production local repository remains | Only UI preferences in localStorage; no `Local*` repositories in the production build |
| 6 | Authentication is server-backed | Cognito sessions; probe 1 returns 401/redirect; OTP E2E via real email in staging |
| 7 | Authorization is enforced | Authz matrix tests (every endpoint × role/relationship) pass; IDOR suite green |
| 8 | Quota is server-authoritative | Probe 3 has no effect; concurrency test at quota = 1 passes |
| 9 | Matching is server-authoritative | Mutual-like concurrency test yields exactly one Duo; no `likesUser` anywhere |
| 10 | Duo realtime is server-authoritative | Two-browser E2E: presence, messages, activities, media sync, reconnect resync |
| 11 | Payments are verified server-side | Signature and webhook tests with signed fixtures; entitlement only from verified state |
| 12 | Photos are stored through production media infrastructure | Upload → processing → moderation → CDN E2E; no data URLs or stock faces |
| 13 | Liveness is production-backed | A Rekognition-backed `Verification` row gates profile creation |
| 14 | Reports and blocks are enforced server-side | A report creates a case; block tests pass in both directions (feed, likes, profile, messages, sockets) |
| 15 | Errors are handled | Every page shows loading, error, unauthorized, forbidden, offline and reconnect states ([02](02_PAGE_AND_ROUTE_COVERAGE.md) §8 all ✅ or n/a) |
| 16 | Loading and empty states are covered | Component tests per page |
| 17 | Automated tests cover critical flows | CI runs unit, component, API, WS and E2E suites; the critical-flow list in [15](15_TESTING_AND_QA_AUDIT.md) §2 is covered |
| 18 | Security controls are implemented | [11](11_SECURITY_AUDIT.md) §4 checklist done; pen test findings resolved; CSP/HSTS live |
| 19 | Observability exists | Dashboards, alarms, traces, error tracking, audit log in production |
| 20 | Secrets are managed correctly | All secrets in Secrets Manager; OIDC deploys; secret scanning in CI |
| 21 | Staging exists | A staging environment mirrors the prod topology; release candidates are tested there |
| 22 | Production deployment is reproducible | Deploy from a tag via CI/IaC; rollback rehearsed |
| 23 | *(added by this audit)* Privacy and compliance flows exist | Consent, deletion, export and rights-request SLA; production privacy notice; counsel sign-off |
| 24 | *(added)* Public claims match reality | Landing "College verified" / "Human verified" backed by live verification |

---

## Appendix A — Master Production Readiness Checklist (brief §53)

**STATUS legend:**
- ✅ DONE (production-grade)
- ◐ PARTIAL (exists, but prototype-grade or client-only)
- ☐ NOT STARTED
- ⚑ DECISION NEEDED (blocked on product or legal)

**OWNER / MODULE** names the backend module ([20](20_PRODUCTION_BACKEND_ROADMAP.md) §2) or the frontend / product / legal / ops owner. **PHASE** refers to [20](20_PRODUCTION_BACKEND_ROADMAP.md) §3.

| Area | Item | STATUS | OWNER / MODULE | DEPENDENCY | PHASE | NOTES |
|---|---|---|---|---|---|---|
| PRODUCT | Core flows designed (Discover → Match → Duo, Confessions, onboarding) | ✅ | product | — | — | Prototype UX is complete and polished |
| PRODUCT | Music room provider decision | ⚑ | product/legal | Spotify policy, licensing | 16 | [08](08_REALTIME_COVERAGE.md) §6 |
| PRODUCT | Movie metadata + "watch together" meaning | ⚑ | product/legal | TMDB agreement | 16 | No streaming rights |
| PRODUCT | Gender identity display and two-way visibility | ⚑ | product | — | 9–10 | G-27 |
| PRODUCT | Confessions pseudonymity (handle = Discover handle) | ⚑ | product | — | 18 | S-28 |
| PRODUCT | Campus-location display (hostel) safety review | ⚑ | product/safety | — | 9 | S-29 |
| PRODUCT | Incognito and read-receipt semantics | ⚑ | product | — | 19 | G-26 |
| PRODUCT | Quota period (rolling vs billing cycle) and upgrade policy | ⚑ | product | payments | 11 | [13](13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md) §2 |
| FRONTEND | Strict TS, lint, build clean | ✅ | frontend | — | — | Validation 2026-09-24 |
| FRONTEND | API client + problem+json handling | ☐ | frontend | 1 | 4 | G-21 |
| FRONTEND | Async service contracts (profiles, media, session) | ☐ | frontend | 1 | 4 | G-22 |
| FRONTEND | Loading / error / unauthorized / offline / reconnect states on every page | ☐ | frontend | 4 | 4–17 | [02](02_PAGE_AND_ROUTE_COVERAGE.md) §8 |
| FRONTEND | Remove simulations, demo tools and prototype copy | ☐ | frontend | replacements | 13–23 | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §7 |
| FRONTEND | Liveness UI via Amplify `FaceLivenessDetector` | ☐ | frontend | verification | 7 | Replaces the blink UI |
| FRONTEND | Razorpay Checkout integration | ☐ | frontend | payments | 20 | CSP allowance |
| BACKEND | NestJS + Fastify skeleton, modules, OpenAPI | ☐ | platform | — | 1 | — |
| BACKEND | Error contract, validation, idempotency middleware | ☐ | platform | 1 | 1 | — |
| BACKEND | Outbox + workers (BullMQ) | ☐ | platform | Redis | 2–3 | — |
| BACKEND | Health endpoints | ☐ | health | 1 | 1 | — |
| DATABASE | PostgreSQL provisioned (local Docker, RDS) | ☐ | ops | 3 | 2 | — |
| DATABASE | Prisma schema for 43 entities + constraints | ☐ | all modules | 2 | 2–20 | Unique pairs, idempotency |
| DATABASE | Migration workflow (expand/contract) + CI check | ☐ | platform | 1 | 2 | R-16 |
| DATABASE | Connection pooling (RDS Proxy / PgBouncer) | ☐ | ops | 3 | 3 | — |
| AUTH | Cognito Essentials pool; EMAIL_OTP; app clients | ☐ | auth | SES production | 5 | VERIFIED requirements |
| AUTH | SES domain identity (SPF, DKIM, DMARC) + production access | ☐ | ops | domain | 3–5 | Sandbox: 200/day, 1/s |
| AUTH | BFF cookies, CSRF, refresh, logout/revoke | ☐ | auth | 5 | 5 | — |
| AUTH | OTP throttling and attempt caps | ☐ | auth | Redis | 5 | — |
| AUTH | Session bootstrap `/v1/me` | ☐ | users | 5 | 5 | — |
| VERIFICATION | College domain allow-list server-side | ◐ | colleges/verification | 2 | 6 | Client-only today |
| VERIFICATION | Google sign-in with `hd` + `email_verified` | ☐ | auth/verification | Google client | 6 | MX is Google-hosted |
| VERIFICATION | Rekognition Face Liveness sessions + thresholds + retention | ☐ | verification | identity pool | 7 | ap-south-1 |
| VERIFICATION | Gates: PR3 and discovery require verification | ☐ | profiles/discovery | 5–7 | 9–10 | Closes probe 1 |
| MEDIA | Presigned uploads, processing worker, variants | ◐ | media | S3 | 8 | Client compression exists |
| MEDIA | Moderation pipeline + human review | ☐ | media/moderation | 8 | 8 | — |
| MEDIA | CDN (OAC), cache and lifecycle rules | ☐ | ops | 3 | 8 | — |
| MEDIA | Remove demo photos and stock faces from production | ☐ | frontend | 8 | 8–10 | M-15/M-16 |
| DISCOVERY | Server feed (eligibility, filters, hidden ranking, cursor) | ◐ | discovery | profiles | 10 | Rules exist client-side |
| DISCOVERY | Passes + undo | ◐ | discovery | 10 | 10 | — |
| DISCOVERY | No people-search API (Discover-only rule) | ✅ (by design) | discovery | — | — | Keep |
| MATCHING | Like + quota + mutual + Duo in one transaction | ◐ | matching | 10 | 11 | Rule exists; data fake |
| MATCHING | Likes received (L2) | ◐ | matching | 11 | 11 | `likesUser` mock |
| MATCHING | Server entitlements (read-only) + no self-upgrade | ☐ | payments/matching | 11 | 11 | Closes probe 3 |
| MATCHING | Unmatch for both + content policy | ◐ | matching/duos | 13 | 12, 17 | — |
| DUO | Duo aggregate split (Duo / DuoMember / presence) | ☐ | duos | 11 | 13 | TD-02 |
| DUO | Membership authorization everywhere | ☐ | duos | 12 | 13 | S-07 |
| DUO | Invitations with expiry job | ◐ | duos | 13 | 16 | 24 h TTL rule exists |
| DUO | Room media state with versions | ◐ | duos | 13 | 16 | — |
| REALTIME | Socket.IO gateway + handshake auth + room authz | ☐ | realtime | 5, 12 | 13 | — |
| REALTIME | Redis adapter; WebSocket-only or sticky sessions | ☐ | realtime/ops | Redis | 13 | Socket.IO docs |
| REALTIME | Presence (TTL), typing | ☐ | realtime | 13 | 13–14 | — |
| REALTIME | Reconnect resync contract (`afterSeq`, versions) | ☐ | realtime/frontend | 13 | 13 | R-05 |
| CHAT | Messages with `clientMessageId` + `seq` | ☐ | messaging | 13 | 14 | R-06 |
| CHAT | Reactions, read receipts honouring settings | ◐ | messaging | 14 | 14 | Simulated today |
| CHAT | Message reporting + limits | ☐ | messaging/moderation | 12 | 14 | — |
| ACTIVITIES | Runs + sealed answers + reveal | ◐ | activities | 13 | 15 | Rules exist; answers leak |
| ACTIVITIES | Two Truths authored by the real partner | ☐ | activities | 15 | 15 | UX change |
| ACTIVITIES | Shared content package (question ids) | ◐ | activities | 1 | 15 | `data/duoActivities.ts` |
| MOMENTS | Server-created moments (12 sources) with uniqueness | ◐ | activities/duos | 15 | 15–17 | — |
| MOMENTS | Timeline API + unseen markers | ◐ | activities | 15 | 17 | — |
| NOTIFICATIONS | Outbox dispatcher, in-app feed, badges | ☐ | notifications | 13 | 19 | G-23 |
| NOTIFICATIONS | Transactional/security email templates | ☐ | notifications | SES | 19 | — |
| NOTIFICATIONS | Preferences applied; Duo mute | ◐ | notifications | 19 | 19 | Placebo today |
| NOTIFICATIONS | Web push | ☐ | notifications | service worker | post-launch | P2 |
| PAYMENTS | Razorpay plans/subscriptions | ☐ | payments | business KYC | 20 | — |
| PAYMENTS | Checkout signature verification | ☐ | payments | 20 | 20 | — |
| PAYMENTS | Webhooks (raw-body HMAC, event dedupe) | ☐ | payments | 20 | 20 | — |
| PAYMENTS | Entitlement state machine (active, halted, expired, refunded) | ☐ | payments | 20 | 20 | — |
| PAYMENTS | GST / invoicing, RBI e-mandate UX | ⚑ | finance/legal | Razorpay | 20 | UNKNOWN |
| SAFETY | Reports persisted + triaged | ☐ | moderation | 12 | 12 | Discarded today |
| SAFETY | Blocks enforced both ways (feed, likes, profile, Duo, sockets, confessions) | ◐ | moderation + all | 12 | 12 | Local, one-sided today |
| SAFETY | Account restrictions (warn, suspend, ban) + session revocation | ☐ | users/moderation | 5 | 12 | — |
| SAFETY | Age gate server-side (≥ 18) | ◐ | profiles | 9 | 9 | Client-only |
| MODERATION | Moderation queue and case model | ☐ | moderation | 12 | 12 | Minimal version is P0 |
| MODERATION | Confessions moderation + rate limits (or flag off) | ☐ | confessions | 12 | 18 | G-15 |
| MODERATION | Staffing, SLAs, escalation runbook | ☐ | ops/product | — | 12 | R-18 |
| ADMIN | Admin realm (MFA, RBAC) | ☐ | admin | 5 | 21 | — |
| ADMIN | Case tools, content removal, user lookup | ☐ | admin | 12 | 21 | Minimal in 12 |
| ADMIN | Entitlement grants / refunds | ☐ | admin/payments | 20 | 21 | — |
| ADMIN | College / domain management | ☐ | admin/colleges | 2 | 21 | — |
| SECURITY | CSP, HSTS, frame-ancestors, Permissions-Policy | ☐ | ops | 3 | 3 | S-16 |
| SECURITY | CORS allow-list, CSRF protection | ☐ | platform | 5 | 5 | — |
| SECURITY | Rate limiting (WAF + app) | ☐ | platform | Redis | 5–18 | G-25 |
| SECURITY | DTO allow-lists + forbidden-field contract tests | ☐ | all | 9 | 9+ | Red flags, `likesUser` |
| SECURITY | Encryption at rest (RDS, S3 KMS) + field encryption for red-flag text | ☐ | ops/profiles | 2–3 | 9 | — |
| SECURITY | Dependency audit, secret scan, pinned actions | ◐ | ops | CI | 1 | `npm audit` runs manually today |
| SECURITY | Pen test before launch | ☐ | security | 23 | 23 | — |
| OBSERVABILITY | Structured logs with redaction | ☐ | platform | 1 | 1 | — |
| OBSERVABILITY | Traces (OTel) + metrics + dashboards | ☐ | ops | 3 | 1–23 | — |
| OBSERVABILITY | Alarms + on-call | ☐ | ops | 23 | 23–24 | — |
| OBSERVABILITY | Frontend error tracking (PII-scrubbed) | ☐ | frontend | 3 | 4 | — |
| OBSERVABILITY | Security audit log | ☐ | platform | 2 | 2+ | — |
| TESTING | Test framework + `test` script | ☐ | all | — | 1 | `npm run test` fails today |
| TESTING | Unit tests for the pure rules (client and server) | ☐ | all | 1 | 1+ | Easy first win |
| TESTING | API integration with Testcontainers | ☐ | backend | 2 | 2+ | — |
| TESTING | Authz matrix + IDOR suite | ☐ | backend | 12 | 12+ | — |
| TESTING | Two-user Playwright E2E (port scratchpad suites) | ☐ | QA | 13 | 13–23 | 467+ checks exist outside the repo |
| TESTING | Load tests (k6) | ☐ | QA | 23 | 23 | — |
| INFRASTRUCTURE | IaC (CDK) for all environments | ☐ | ops | — | 3 | — |
| INFRASTRUCTURE | ECS Fargate api + worker; ALB with WebSockets | ☐ | ops | 3 | 3, 13 | — |
| INFRASTRUCTURE | ElastiCache, RDS Multi-AZ, S3, CloudFront, WAF | ☐ | ops | 3 | 3–8 | — |
| INFRASTRUCTURE | Region ap-south-1 (Rekognition, SES, Cognito available) | ⚑→✅ recommended | ops | — | 3 | VERIFIED availability |
| CI/CD | GitHub Actions: lint, typecheck, test, build, audit, secret scan | ☐ | ops | 1 | 1 | Commands pass locally |
| CI/CD | OIDC deploys; environment promotion | ☐ | ops | 3 | 3 | — |
| CI/CD | Migration step with gating | ☐ | ops | 2 | 2 | — |
| DEPLOYMENT | Staging environment | ☐ | ops | 3 | 3, 24 | — |
| DEPLOYMENT | Reproducible prod deploy + rollback | ☐ | ops | 23 | 24 | — |
| DEPLOYMENT | Campus beta rollout plan | ☐ | product/ops | 23 | 24 | — |
| DOCUMENTATION | Phase 0 audit | ✅ | this document set | — | 0 | `docs/05-audits-and-qa/production-audit/phase-0/` |
| DOCUMENTATION | OpenAPI + ADRs (architecture decisions) | ☐ | platform | 1 | 1+ | — |
| DOCUMENTATION | Runbooks (incidents, moderation, payments) | ☐ | ops | 23 | 23 | — |
| DOCUMENTATION | README / ARCHITECTURE updates for the backend | ◐ | all | 1 | 1+ | Frontend docs are accurate |
| PRIVACY | Production privacy notice + consent capture (versioned) | ☐ | legal/users | 5 | 22 | DPDP |
| PRIVACY | Contact / DPO details displayed | ☐ | legal | — | 22 | VERIFIED requirement |
| PRIVACY | Rights requests (access, correction, erasure, nomination) with a 90-day SLA | ☐ | users | 2 | 22 | VERIFIED requirement |
| PRIVACY | Breach response plan (notify affected users without delay; Board timeline UNKNOWN) | ☐ | security/legal | — | 22 | — |
| PRIVACY | Analytics consent and allow-list | ☐ | product | — | post-launch | — |
| DATA RETENTION | Retention schedule per data class | ☐ | legal/platform | — | 22 | [11](11_SECURITY_AUDIT.md) §7 |
| DATA RETENTION | Deletion jobs (account, Duo on unmatch, media, liveness artefacts) | ☐ | users/workers | 2 | 17, 22 | — |
| DATA RETENTION | Legal hold for reported content | ☐ | moderation | 12 | 17 | — |
| DISASTER RECOVERY | RPO/RTO targets agreed | ⚑ | ops/product | — | 3 | Suggested RPO ≤ 15 min, RTO ≤ 4 h |
| DISASTER RECOVERY | RDS PITR + snapshot copy + restore drills | ☐ | ops | 2 | 2, 23 | — |
| DISASTER RECOVERY | S3 versioning/replication decision | ☐ | ops | 8 | 8 | — |
| DISASTER RECOVERY | Redis loss tolerance (presence/adapter ephemeral; BullMQ persistence) | ☐ | ops | 3 | 3 | — |

## Appendix B — No-Mock-Left-Behind (summary of [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §7)

Production-runtime mock or local implementations to eliminate. **All are still present; none were removed in Phase 0.**

| Mock / local implementation | Replacement |
|---|---|
| `MockOtpService` | Cognito EMAIL_OTP |
| `MockGoogleAuthService` + `GoogleOAuthPopup` + `googleDemoAccounts` | Real Google + `hd` checks |
| `DomainCollegeVerificationService` (client) | Server allow-list |
| `MockLivenessService` | Rekognition |
| `LocalAuthService` + snapshot restore | Server users and sessions |
| Router-state verification hand-off | Session |
| `RequireOnboarding` flag guard | Session guard |
| `LocalProfileRepository` + bundled profiles + `likesUser` + static `verified` | Feed / profile APIs |
| `LocalPhotoStore` + demo photos | S3 pipeline |
| `LocalUsernameService` | Username API |
| `LocalConfessionService` + seed wall | Confessions API |
| Local-only reports / blocks / unmatch | Moderation APIs |
| `MockDuoPartnerService` + partner scripts + scheduler + simulation fields | Real partner via realtime |
| `LocalDuoSync` | Socket.IO |
| Client-held partner answers | Sealed answers |
| `MockMusicService` / `MockMovieService` | Decision-dependent |
| Free `choosePlan` + client quota | Entitlements + Razorpay |
| `useSimulatedLoad` / `simulateLatency` | Real request state |
| Client ids | Server ids |
| Placebo settings | Implemented or hidden |
| Developer tools and prototype copy | Removed |
| localStorage as system of record | API |

## Appendix C — Validation commands (brief §58)

| Command | Exit | Notes |
|---|---:|---|
| `npm run typecheck` | 0 | Clean |
| `npm run lint` | 0 | Clean |
| `npm run test` | **1** | `Missing script: "test"`: no framework (G-17) |
| `npm run build` | 0 | Largest chunk `AppScreens` 283.9 kB (72.0 kB gzip) |
| `npm audit` | **1** | 2 moderate (react-router `GHSA-wrjc-x8rr-h8h6`, `GHSA-337j-9hxr-rhxg`); fix is the breaking v7.18.4. **Not applied** |

Full table with likely cause, impact and recommendation: [15](15_TESTING_AND_QA_AUDIT.md) §4.

---

**End of Phase 0.** The backend has not been implemented, mocks have not been deleted, and the frontend has not been redesigned or rewritten.
