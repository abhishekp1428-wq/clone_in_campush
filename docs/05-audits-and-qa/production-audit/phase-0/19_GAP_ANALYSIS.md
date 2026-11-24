# 19 · Gap Analysis and Risk Register

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Classification (brief §45): **P0: blocks production** · **P1: critical** · **P2: important** · **P3: polish / future**.
> **★** marks a P0 gap that is also a security, privacy, safety or legal exposure if shipped as-is.
> Each gap states WHAT / WHERE / WHY / IMPACT / RECOMMENDED SOLUTION (brief Rule 7). **No gap was fixed in Phase 0.**

## 1. Summary

| Priority | Count | Meaning |
|---|---:|---|
| P0 | **16** (14 ★) | The product must not go live with real users until closed |
| P1 | **16** | Required for a credible v1; may trail P0 by a phase but must be in the launch scope |
| P2 | 5 | Important soon after launch |
| P3 | 3 | Polish / future |
| **Total** | **40** | |

"Critical gaps" in the final summary means **P0 + P1 = 32**.

## 2. Gap register

### P0: blocks production

| ID | ★ | WHAT | WHERE (evidence) | WHY it matters | IMPACT if shipped | RECOMMENDED SOLUTION | Phase |
|---|---|---|---|---|---|---|---|
| G-01 | ★ | No backend, API or database; localStorage is the system of record for all domain state | [01](01_REPOSITORY_INVENTORY.md) §1; `state/persistence.ts:177-179` (M-55) | Nothing is shared between users or devices; everything is tamperable | No real product; data loss; tampering | Modular-monolith API + PostgreSQL ([20](20_PRODUCTION_BACKEND_ROADMAP.md)) | 1–3 |
| G-02 | ★ | Authentication is simulated: fixed OTP `123456` checked in the browser; no sessions or tokens; no OTP throttling; email can't be delivered (SES sandbox, no domain auth) | `MockOtpService.ts:6,27`; [10](10_AUTH_AND_VERIFICATION_AUDIT.md) §2 | Anyone can "prove" any college address | Account impersonation | Cognito EMAIL_OTP (Essentials + SES production access) behind `/v1/auth`, BFF cookies, throttles | 5 |
| G-03 | ★ | Verification gates bypassable: `/onboarding` public; guard = local flag; sign-up trusts router state | `AppScreens.tsx:43`; `RequireOnboarding.tsx:8`; `SignUpScreen.tsx:46-64`; **probe 1** | Non-students can create profiles | Trust model collapses; landing claims false | Server gates: PR3 and all discovery APIs require verified email + liveness | 4–9 |
| G-04 | ★ | College membership = client-side suffix check; Google path is simulated; no `hd` / `email_verified` validation | `DomainCollegeVerificationService.ts:17-23`; M-04–M-06 | Membership is the product's core promise | Outsiders join | `CollegeDomain` allow-list server-side; Google ID-token verification with `hd` (MITS mail is Google-hosted: MX verified) | 6 |
| G-05 | ★ | Human verification always passes, while "Human verified" is claimed publicly | `MockLivenessService.ts`; `landing/sections/Safety.tsx:16-17` | Fake-profile deterrent missing; misleading claim | Catfishing risk; consumer-protection exposure | Rekognition Face Liveness (session flow); remove claims until live | 7 |
| G-06 | ★ | Entitlements and like quota are client-authoritative and writable; plan switching refills likes; no race protection | **probe 3**; `AppProvider.tsx:313-324`; `lib/likeQuota.ts` | Monetisation and fairness | Free Crush+, unlimited likes | Server `Entitlement` + `QuotaPeriod` with atomic decrement; plans read from `/v1/plans` | 11 |
| G-07 | ★ | Matching decided by a static `likesUser` flag; no mutual-like transaction; duplicate protection only in client arrays | `social.ts:144-150`; `types/profile.ts:44` | Core loop is fake; the flag would leak "who likes you" | No real matches; privacy leak | Like + mutual check + Duo creation in one transaction with unique constraints | 11 |
| G-08 | ★ | All people are 14 bundled fictional profiles with third-party stock faces of real people | `data/profiles.ts`; `data/demoPhotos.ts` (M-12, M-15) | "Production user data would still come from mock data" | Misrepresentation; consent issues | Server feed; exclude bundled data and stock faces from production builds | 9–10 |
| G-09 | ★ | Safety not enforced: reports discarded, blocks one-sided and local, no moderation queue or minimal admin | `SafetyFlows.tsx:101`; `LocalConfessionService.ts:124-129`; `social.ts:191-198` | A dating app must act on harassment | Unaddressed abuse; legal exposure | `/v1/reports`, `/v1/blocks` enforced both ways in every query and socket; minimal moderation queue + actions (AD1–AD4) | 12 |
| G-10 | | Conversations and all Duo state exist on one device with a simulated partner; no server persistence | `MockDuoPartnerService`; `types/duo.ts:347-380` | The Duo is the product after the match | No real conversations | Messaging + Duo modules; persistence first (REST), realtime next (G-19) | 13–17 |
| G-11 | ★ | Photos stored as data URLs in localStorage; no upload, processing or moderation; "Add a demo photo" lets users wear strangers' faces | `LocalPhotoStore.ts`; `PhotoGrid.tsx:48-50,207-211` (M-16, M-17) | Profiles need real, moderated photos | Catfishing, explicit content, impersonation | S3 presigned pipeline + moderation; remove demo photos | 8 |
| G-12 | ★ | Sensitive fields (DOB, email, **red flags**) at rest in plaintext localStorage; no server-side field-level privacy or DTO separation | **probe 2**; M-56 | Red flags must remain private | Private data exposed on shared devices or via XSS; later DTO leaks | `PrivateRedFlag` table, owner-only access, DTO allow-lists, contract tests, encrypted free text | 9 |
| G-13 | ★ | Legal/privacy compliance missing: production privacy notice and consent, contact / DPO, rights requests (90-day SLA), account deletion, retention policy | `pages/Privacy.tsx` (prototype copy); no deletion flow ([03](03_FEATURE_COVERAGE_MATRIX.md) §7) | DPDP Act/Rules (notified 14 Nov 2025; 18-month phase-in) | Penalties up to ₹250 crore (security safeguards) / ₹200 crore (breach or children's obligations) | Consent (U5), deletion (U3), export (U4), `DataRequest` workflow, retention jobs, counsel review | 22 (+ threads through 5, 9) |
| G-14 | ★ | Age gate is client-only (self-declared DOB) | `lib/onboarding.ts` (`MIN_AGE`) | 18+ dating app; minors' data needs verifiable parental consent under DPDP | Minors on a dating platform | Server-enforced DOB ≥ 18, immutable DOB, policy on stronger assurance (decision) | 9 |
| G-15 | ★ | Confessions: UGC with no server moderation, rate limits or abuse handling; a seeded wall with fabricated loves | `LocalConfessionService.ts`; `data/confessions.ts` (M-19, M-20) | Anonymous-feeling UGC attracts abuse | Harassment, defamation, fake activity | Server wall + moderation + limits, or **feature-flag Confessions off** at launch | 18 |
| G-16 | | No infrastructure: hosting, environments, secrets management, CI/CD, backups | [16](16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md) | Nothing can be deployed reproducibly | — | AWS baseline (IaC), GitHub Actions with OIDC, staging | 1–3, 24 |

### P1: critical

| ID | WHAT | WHERE | IMPACT | RECOMMENDED SOLUTION | Phase |
|---|---|---|---|---|---|
| G-17 | Zero automated tests in the repo; no framework or script (`npm run test` → missing script) | [15](15_TESTING_AND_QA_AUDIT.md) | Regressions in auth, quota, matching, privacy | Vitest (rules), Testing Library, API integration (Testcontainers), Playwright E2E (port scratchpad suites), authz matrix tests | 1 → 23 (continuous) |
| G-18 | No payments: Razorpay orders/subscriptions, signature verification, webhooks, refunds, failed payments, expiry | [13](13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md) | Can't charge; launch must be Free-only until done | Razorpay Subscriptions + webhooks + entitlement state machine | 20 |
| G-19 | No realtime transport: gateway, Duo rooms, presence, typing, reconnect/resync, event idempotency | [08](08_REALTIME_COVERAGE.md) | Duo feels dead; missed events | Socket.IO gateway + Redis adapter + REST resync contract | 13 |
| G-20 | The partner's hidden activity answers are held in the client before reveal | `types/duo.ts:141-203` (M-25) | Cheating; spoils reveals | Sealed `ActivityAnswer` + reveal endpoint | 15 |
| G-21 | Missing UI states: error, unauthorized, forbidden, timeout, offline, reconnect, partial failure; fake loading timers; Confessions without failure handling | [02](02_PAGE_AND_ROUTE_COVERAGE.md) §8 | Broken UX under real network conditions | Request-state layer; problem+json code → copy mapping; retry/backoff; offline queue for messages | 4 |
| G-22 | Service interfaces not production-shaped: sync `ProfileRepository`/`PhotoStore`, boolean OTP, stream-based liveness, snapshot `progress` restore | [05](05_SERVICE_ADAPTER_AUDIT.md) | Adapter swap impossible without contract changes | Evolve interfaces first (Phase 4), then swap implementations | 4 |
| G-23 | No notifications (in-app unread, transactional/security email); toggles are placebo | [14](14_NOTIFICATIONS_AUDIT.md) | Users miss matches and messages; no security notices | Outbox → dispatcher → in-app + SES (push P2) | 19 |
| G-24 | No observability: logs, metrics, traces, error tracking, alerting, audit log | [16](16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md) §2.3 | Blind operations; no incident response | OTel + CloudWatch + error tracking + AuditLog | 1, 23 |
| G-25 | No rate limiting or abuse controls (likes, messages, confessions, reports, username checks, uploads, OTP) | [11](11_SECURITY_AUDIT.md) S-21 | Spam, cost abuse, email bombing | WAF + per-route limits in Redis | 5 → 18 |
| G-26 | Placebo privacy controls (incognito, read receipts) | `Settings.tsx:252-287` (M-36) | Misleads users about privacy | Implement server-side or hide before launch | 19 |
| G-27 | Gender/visibility model mismatch: 5 identities + custom at onboarding, but discovery supports only binary `gender` and a one-sided "Show me" | `types/profile.ts:23`; `lib/discovery.ts:17-23` | Non-binary users mis-filtered or invisible; one-sided visibility | Product decision on identity display, two-way preferences, filtering; then the data model | 9–10 |
| G-28 | Discovery at scale: server queue, cursor pagination, stable ordering, exclusion sets, hidden ranking | `lib/discovery.ts` (in-memory 14 profiles) | Doesn't scale beyond bundled data | D1 with cursor + session-stable ordering | 10 |
| G-29 | Media-room provider decisions (Spotify policy/Premium; TMDB commercial agreement; no streaming rights) | [08](08_REALTIME_COVERAGE.md) §6–7 | Music/Movie rooms can't become real as designed | Product/legal decision; keep interfaces provider-neutral; flag rooms | 16 |
| G-30 | Web security baseline: CSP, HSTS, framing, CORS allow-list, token storage strategy, CSRF | [11](11_SECURITY_AUDIT.md) S-16–S-19 | XSS / clickjacking / CSRF exposure | CloudFront headers policy; BFF cookies + CSRF | 3, 5 |
| G-31 | Backups, disaster recovery, data-retention schedule | [16](16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md) §2.3; [11](11_SECURITY_AUDIT.md) §7 | Data loss; compliance gaps | RDS PITR, restore drills, retention jobs | 2, 22 |
| G-32 | Full admin console (RBAC, audit, user/entitlement tools, college/domain management) beyond the minimal P0 moderation actions | none exists | Slow, unaudited operations | Admin module + separate UI | 21 |

### P2: important

| ID | WHAT | WHERE | RECOMMENDED SOLUTION | Phase |
|---|---|---|---|---|
| G-33 | Push notifications (web push; no service worker today) | `public/` | VAPID + service worker; iOS needs an installed PWA (confirm) | post-launch |
| G-34 | Multi-campus tenancy (hard-coded MITS Gwalior / `mitsgwl.ac.in`) | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §6 | `College`/`CollegeDomain` data + copy from context (data model from day one; UI later) | 2, 6, post-launch |
| G-35 | Dependency upgrades: react-router 7 (clears 2 moderate advisories), React 19, Tailwind 4, TS/ESLint majors; redundant `baseline-browser-mapping` | [18](18_TECHNICAL_DEBT_AND_DEAD_CODE.md) §4 | Separate upgrade PRs with E2E coverage | 23 |
| G-36 | Product analytics (privacy-first, consented, event allow-list) | none | Decide a tool; exclude sensitive fields | post-launch |
| G-37 | Edit-profile gaps: DOB, identity and red flags not editable; college is free text (not bound to verified membership); photo moderation states absent | `pages/EditProfile.tsx` | Product decisions + PR4 rules | 9 |

### P3: polish / future

| ID | WHAT | RECOMMENDED SOLUTION |
|---|---|---|
| G-38 | Dark mode toggle is placebo (~160 `bg-white` / ~178 `text-white` to vet) | Implement or hide the toggle |
| G-39 | Dead and stale code cleanup (Splash, legacy migrations, simulation remnants after replacement) | Phase 23 cleanup with `knip` in CI |
| G-40 | Performance and accessibility regression suites live outside the repo | Port `perf-*`, `audit-app` (axe) and landing checks into CI |

## 3. Risk register (brief §55)

| # | Risk | Severity | Current evidence | Impact | Recommended mitigation | Phase |
|---|---|---|---|---|---|---|
| R-01 | Authentication bypass / impersonation | Critical | Fixed OTP, local guard, router-state hand-off (probe 1) | Non-students and impostors on the platform | Cognito + server sessions + verification gates | 5–7 |
| R-02 | Authorization gaps (IDOR on Duos, profiles, messages) | Critical (TARGET) | No authz layer exists; deterministic ids (`duo-${profileId}`) | Private Duo content exposed | Default-deny policies; membership checks; UUIDs; authz test matrix | 1, 13 |
| R-03 | Quota race conditions | High | Client decrement; multi-tab last-write-wins | Overspend / unfairness | Atomic conditional update; idempotency keys | 11 |
| R-04 | Duplicate match / Duo creation | High | Client-only `exists` check | Two Duos per pair; split conversations | Unique pair constraint; single transaction | 11 |
| R-05 | WebSocket reconnect gaps | High | No transport; simulation hides the problem | Missed messages and invitations | Resync contract (`afterSeq`, snapshots, versions) | 13 |
| R-06 | Message duplication | Medium | Retry keeps the local id only | Duplicates after retry or reconnect | `clientMessageId` unique index | 14 |
| R-07 | Payment / entitlement spoofing | Critical | probe 3; plan-switch refill | Revenue loss | Server entitlements from verified payments | 11, 20 |
| R-08 | File-upload abuse | High | Client MIME check only | Malware/explicit content; storage costs | Presigned conditions, re-encode, moderation, quotas | 8 |
| R-09 | Privacy leaks via API responses | Critical | Types mix private and public fields (`UserProfile`, `likesUser`) | Private data exposure | DTO allow-lists; contract tests | 9–10 |
| R-10 | Accidental red-flag exposure | Critical | Plaintext in 3 localStorage keys; no DTO tests | Breach of an explicit product promise | Separate table; owner-only repository; logging redaction; tests | 9 |
| R-11 | Hard-coded college assumption | Medium | 20+ references (§6 of [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md)) | Blocks expansion; wrong copy | Tenant tables + context | 2, 6 |
| R-12 | Sensitive state in localStorage | High | probe 2 | Exposure on shared devices / XSS | Server storage; minimal cache; logout clears | 4–9 |
| R-13 | Mock-partner architecture shapes the domain model | High | Simulation fields in `Duo`; viewer-relative runs | Wrong schema if copied 1:1 | Derive the schema from [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md), not from the types | 2, 13 |
| R-14 | External API dependency / policy (Spotify, TMDB, Rekognition availability, SES sandbox) | High | Research ([09](09_EXTERNAL_INTEGRATION_MATRIX.md)) | Features blocked or non-compliant | Decisions before build; feature flags; provider abstraction | 3, 16 |
| R-15 | Media storage costs and leakage | Medium | none yet | Cost overruns; photo scraping | Variants, lifecycle rules, signed URLs (decision), rate limits | 8 |
| R-16 | Database migration risk (schema churn during rapid phases) | Medium | New schema | Downtime or data loss | Prisma migrations, expand/contract, backups before migrate, staging rehearsal | 2 → 24 |
| R-17 | Legal non-compliance (DPDP, intermediary rules for UGC) | High | No notice, consent, DSR or grievance flow | Penalties; takedown obligations unmet | Counsel review; compliance phase; grievance contact | 22 |
| R-18 | Moderation capacity (reports without people to act) | High | No process | Harm persists | Staffing plan, SLAs, tooling (AD1–AD4) | 12, 21 |
| R-19 | Liveness false rejects / accessibility | Medium | Not yet integrated | Legitimate students blocked | Retry limits, manual review path | 7 |
| R-20 | Uncommitted work lost | Medium | 77 modified + 4 untracked files | Lost prototype improvements | Commit the working tree before Phase 1 | 1 |
