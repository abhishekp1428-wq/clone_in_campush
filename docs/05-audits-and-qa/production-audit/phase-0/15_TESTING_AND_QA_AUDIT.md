# 15 · Testing and QA Audit (+ validation command results)

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).

## 1. Tests in the repository (VERIFIED)

| Test type | Count in repo | Framework / config | Evidence |
|---|---:|---|---|
| Unit | **0** | none | No `*.test.*` / `*.spec.*` files; no `__tests__` folders |
| Integration | **0** | none | — |
| Component | **0** | none (no Testing Library) | `package.json` |
| API | **0** | n/a (no API) | — |
| WebSocket | **0** | n/a | — |
| E2E | **0** | none (no Playwright/Cypress config) | — |
| Test script | **missing** | `npm run test` → `Missing script: "test"` | §4 |

**Outside the repo (not coverage):** during development, browser suites were run from a session scratchpad using `playwright-core` + headless Edge against a local preview build. They are **not versioned, not in CI and not reproducible** by another engineer, so they don't count as test coverage. They are, however, a valuable specification to port.

| Scratchpad suite (not in repo) | Last reported result | What it exercised |
|---|---|---|
| `journeys.mjs` | 116 checks | Sign-up, onboarding, login restore, unblock, reading pages, 404 |
| `duo-journeys.mjs` | 158 checks | Discover, Matches rail, Confessions, undo |
| `duo-experience.mjs` | 73 checks | Duo rooms and activities |
| `custom-photos-celebration.mjs` | 64 checks | Every onboarding answer type, upload, celebration |
| `steps-edge.mjs` | 26 checks | Back/forward, double tap, six phone sizes |
| `tabs-fit.mjs` | pass | Discover never scrolls |
| `landing.mjs` | 30 checks | Landing page |
| `audit-app.mjs` | axe-core WCAG 2.2 AA + tap targets on 28 screens | Accessibility |
| `perf-*.mjs`, `landing-*.mjs` | measurements | Animation and load performance |
| `phase0-probes.mjs`, `phase0-probe-onboarding.mjs` | 3 probes (this audit) | Verification bypass, red flags at rest, entitlement spoof |

## 2. Mapping: tests → pages, services, business rules, critical flows

| Area | Tests in repo | Most important missing tests (TARGET) |
|---|---|---|
| **Auth** | none | OTP start/verify/resend/expiry/attempt caps; domain rejection; Google `hd` and `email_verified`; session refresh and expiry; logout revocation; unauthorised 401 handling |
| **Verification** | none | Liveness session create/result; threshold; retries; gates on PR3 and the feed |
| **Quota** | none | Allowance per plan; period rollover; **concurrent likes at quota = 1** (exactly one succeeds); plan change doesn't refill; clock independence |
| **Matching** | none | Mutual like creates exactly one Duo under concurrency; no match for one-way likes; blocked pairs can't like or match |
| **Payments** | none | Signature verification (valid/invalid); webhook raw-body HMAC; duplicate webhook events; entitlement transitions (active → halted → expired); refund |
| **Duo state** | none | Membership authorization; ended Duo returns 410; invitation expiry; media state versioning |
| **Blocking** | none | Block hides both ways in feed, likes received, profile GET, messages, sockets; unblock semantics (BR-31) |
| **Permissions** | none | Full authorization matrix (each endpoint × {owner, member, non-member, blocked, suspended, admin roles}); IDOR suite |
| **Private red flags** | none | Contract tests: no public DTO contains `redFlags`/`customRedFlag`; logs redact them; only the owner's GET returns them |
| **Message idempotency** | none | Same `clientMessageId` twice → one message; ordering by `seq`; reconnect resync |
| **Activities** | none | Sealed answers never returned before both lock; reveal creates exactly one moment (BR-44/45) |
| **Onboarding rules** | none | Server validation mirrors all 16 steps (BR-09…BR-19) |
| **Confessions** | none | Identifying-content rejection (@handles, emails, phones); rate limits; author id never serialised |
| **Pages** | none | Playwright journeys (port the scratchpad suites) + loading/empty/error/offline states per page ([02](02_PAGE_AND_ROUTE_COVERAGE.md) §8) |
| **Accessibility / performance** | none | axe in CI; Lighthouse/perf budgets on the landing and Discover |

**Easy first wins (INFERRED):** `state/social.ts`, `state/duo/*.ts`, `lib/discovery.ts`, `lib/likeQuota.ts`, `lib/onboarding.ts`, `lib/confessions.ts` and `lib/username.ts` are **pure functions**. Unit tests there pin down the business rules the server must re-implement (BR table in [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §4) and act as an executable specification.

## 3. Recommended test strategy (TARGET)

| Layer | Tooling (candidates) | Scope | Gate |
|---|---|---|---|
| Unit | Vitest | Pure rules (client and server), validators, mappers | Every PR |
| Component | Vitest + Testing Library | Screens' loading, empty, error and offline states | Every PR |
| API integration | Jest/Vitest + Fastify inject/Supertest + **Testcontainers** (Postgres, Redis) | Each endpoint's happy path, validation, authz matrix, idempotency | Every PR |
| Contract | OpenAPI schema diff + DTO snapshot tests (forbidden-field assertions) | Public vs private fields | Every PR |
| WebSocket | socket.io-client in integration tests | Join authz, events, reconnect resync, eviction on block | Every PR |
| E2E | Playwright (port the scratchpad journeys) against dev/staging | Critical journeys with two real browser contexts (user A and B) | Pre-release |
| Security | Authz fuzzing, dependency audit, secret scan, ZAP baseline, external pen test | — | Pre-launch |
| Load | k6 | Feed, likes, messages, sockets (connections per task) | Pre-launch |
| Accessibility | axe (Playwright) | WCAG 2.2 AA | Every PR (key screens) |

## 4. Validation command results (brief §58)

Run on 2026-09-24 in `frontend/` (Node v24.11.1, npm 11.14.1). The same results were observed earlier in this session. **No failures were fixed** (brief Rule 7).

| COMMAND | EXIT STATUS | ERROR | LIKELY CAUSE | IMPACT | RECOMMENDATION |
|---|---|---|---|---|---|
| `npm run typecheck` (`tsc -b`) | **0** (41 s) | — | — | Strict TypeScript is clean | Keep in CI |
| `npm run lint` (`eslint .`) | **0** (119 s) | — | — | Lint clean (no `any`, consistent type imports, no unused imports) | Keep in CI; the long runtime reflects this machine's throttled CPU |
| `npm run test` | **1** | `npm error Missing script: "test"` | No test framework or script exists | **Zero automated coverage** of any business rule | Add Vitest + a `test` script (Phase 1), then the layers in §3 |
| `npm run build` (`tsc -b && vite build`) | **0** (33 s; Vite "built in 25.94s") | — | — | Production bundle builds. Largest chunks: `AppScreens` 283.9 kB (72.0 kB gzip), `vendor` 175.6 kB (58.9 kB), `react` 162.3 kB (53.3 kB), `rooms` 86.0 kB (29.2 kB), `LandingPage` 65.3 kB (18.1 kB) | Add bundle-size budgets in CI. (The build writes the gitignored `dist/`; no tracked files change) |
| `npm audit` | **1** | 2 moderate: `react-router` 6.0.0–7.17.0 (GHSA-wrjc-x8rr-h8h6 open redirect via backslash in `<Link>`/`useNavigate`; GHSA-337j-9hxr-rhxg SSR `deserializeErrors`); `react-router-dom` depends on it. Fix: `react-router-dom@7.18.4` (breaking) | Outdated major version of the router | Low exploitability today (INFERRED: no user-controlled navigation targets; no SSR), see [11](11_SECURITY_AUDIT.md) S-24 | Plan the v7 upgrade (G-35); **do not** run `npm audit fix --force` blindly |

## 5. QA gaps summary

- **P1 (G-17):** no tests exist for any critical flow listed in the brief (auth, quota, matching, payments, Duo state, blocking, permissions, private red flags, message idempotency).
- The only verification assets (scratchpad suites) are outside version control.
- No CI runs even the passing checks (typecheck, lint, build) automatically.
