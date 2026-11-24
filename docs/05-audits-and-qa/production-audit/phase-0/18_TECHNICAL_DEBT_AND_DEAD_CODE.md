# 18 · Technical Debt, Dead Code, Base44 Legacy and Dependencies

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels). **Nothing was deleted** (brief: "Do NOT delete anything yet").

## 1. Dead code and stale architecture (brief §46)

| Kind | Item | Evidence | Label | Recommended cleanup (later phase) |
|---|---|---|---|---|
| Unused route / component | `pages/Splash.tsx` (84 lines) is declared at `/` but never renders (the `index` route and the landing `Surface` win) | `app/AppScreens.tsx:36-41` comment; probe renders | **DEAD CODE** | Delete the route and component (Phase 23) |
| Unused files | **None**: every `.ts`/`.tsx` file is imported by at least one other (import-graph scan of 265 modules, 2026-09-24) | scratch scan | VERIFIED | Add `knip` (or `ts-prune`) to CI to catch unused **exports**, which were not scanned (UNKNOWN) |
| Obsolete mock services (after replacement) | `MockOtpService`, `MockGoogleAuthService`, `MockLivenessService`, `MockDuoPartnerService`, `LocalAuthService`, `LocalProfileRepository`, `LocalPhotoStore`, `LocalUsernameService`, `LocalConfessionService`, `LocalDuoSync`, `latency.ts`, `useSimulatedLoad` | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §7 | PROTOTYPE LOGIC | Delete **after** each real adapter ships (or keep some as explicit dev-only adapters excluded from production builds) |
| Simulation-only state | `state/duo/scheduler.ts`, `nextDueAt`/`applyDue` (`social.ts:356-380`), `clock`, Duo fields `pendingReply`, `partnerReplies`, `partnerEvents`, `partnerRoom`, `partnerListening`, `partnerWatching`, `PartnerEvent` type, `data/partnerScripts.ts` | `types/duo.ts:91-96,281,291,326-341,368-377` | PROTOTYPE LOGIC | Delete with the realtime migration (Phases 13–16) |
| Legacy state and migrations | `likesRemaining` migration (`persistence.ts:135-139`); ignored legacy `password` in accounts (`LocalAuthService.ts:22`); legacy intent labels (`lib/intent.ts`); legacy city placeholder repair (`lib/parse.ts:107-112`); old `notifications`, `matches`, `super-likes` fields ignored (`persistence.ts:2-3`) | cited | **STALE CODE** | Delete once no prototype data needs loading (no production users have prototype data) |
| Duplicate implementations | Two id generators: `lib/ids.ts newId(prefix, now)` and a private `newId()` in `LocalPhotoStore.ts:13-15` | cited | Minor duplication | Both replaced by server ids |
| Duplicate data models | `UserProfile` (own, with private fields) and `DiscoveryProfile` (others, with `likesUser`) overlap heavily; `ThisOrThatRound` is an alias of `ChoiceRound` | `types/user.ts`, `types/profile.ts`, `types/duo.ts:110-111` | Design debt | Replace with `PublicProfile` / `PrivateProfile` generated from OpenAPI ([06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §6) |
| Prototype-only utilities | `simulateLatency`, `useSimulatedLoad`, developer resets (`resetDemo`, `resetDiscoveryDemo`), "Clear demo data" error fallback, `demoCode` | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) | UI DEMO / PROTOTYPE LOGIC | Remove or gate to non-production |
| Unused hooks | None found (all 14 hooks imported) | scan | VERIFIED | — |
| Dead types | `DuoPresence` is documented as "derived, never stored" and stays valid; `PartnerEvent`, `PendingReply` and `PartnerTiming` become dead after the migration | `types/duo.ts` | INFERRED | Remove in Phase 13–16 |
| Old route logic | Known router issue: `index` outranks `Splash` at `/`; documented in ARCHITECTURE.md "Known issues" | `AppScreens.tsx:36-41` | STALE | Resolve by deleting Splash |
| Tool config | `components.json` (shadcn CLI config) has no runtime effect | file | Harmless | Keep or delete |

## 2. Technical debt register

| ID | Debt | Evidence | Impact on the backend migration | Priority |
|---|---|---|---|---|
| TD-01 | `AppProvider.tsx` is 1,015 lines: owns state, persistence, simulation timers, ~53 commands and event publishing | file | The main migration hotspot; needs splitting into services + a server-state cache | P1 |
| TD-02 | The Duo aggregate mixes shared, per-member and simulation-only fields in one persisted object | `types/duo.ts:347-380` | Must be split into Duo / DuoMember / realtime presence | P1 |
| TD-03 | Activity runs are **viewer-relative** (`mine` / `theirs`) with the partner's hidden answers inside | `types/duo.ts:113-237` | Needs per-user sealed answers; UI selectors compute `mine`/`theirs` | P1 |
| TD-04 | Synchronous service contracts (`ProfileRepository`, `PhotoStore`) | [05](05_SERVICE_ADAPTER_AUDIT.md) | Every consumer must handle async, loading and errors | P1 |
| TD-05 | No request-state / error-handling patterns; fake loading timers | [02](02_PAGE_AND_ROUTE_COVERAGE.md) §8 | New UX states on every screen | P1 |
| TD-06 | Zero automated tests in the repo | [15](15_TESTING_AND_QA_AUDIT.md) | Regressions during migration; pure rules in `state/**` are easy first targets | P1 |
| TD-07 | 77 modified + 4 untracked files uncommitted; a single commit of history | `git status` | Risk of losing work; no baseline for diffs | P1 (process) |
| TD-08 | Hard-coded single campus | [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §6 | Tenancy later | P2 |
| TD-09 | Placebo settings (incognito, read receipts, notifications, theme) | M-36 | Must be implemented or hidden | P1 (privacy ones) / P3 (theme) |
| TD-10 | Legacy migrations and parsers for localStorage (`lib/parse.ts` 138 lines, `lib/parseDuo.ts` 421 lines) | files | Replaced by API schemas; keep the *pattern* (validate untrusted data) | P3 |
| TD-11 | Dependency majors behind + 2 moderate advisories | §4 | Upgrade plan | P2 |
| TD-12 | No `.gitattributes` (LF/CRLF warnings) | git output | Noisy diffs across Windows and Linux CI | P3 |
| TD-13 | Font licence files (OFL) not shipped with the self-hosted fonts | `public/fonts` | Compliance nit | P3 |
| TD-14 | The development test and perf suites live in a scratchpad, outside the repo | [15](15_TESTING_AND_QA_AUDIT.md) | Knowledge not versioned | P1 |
| TD-15 | ARCHITECTURE.md "known issues": Splash never renders; dark-mode toggle placebo; Past matches only holds unmatched Duos | ARCHITECTURE.md | Product clarifications | P3 |

## 3. Base44 / prototype legacy audit (brief §47)

| Search target | Result | Status |
|---|---|---|
| `Base44` / `base44` in source | 0 occurrences in `frontend/src`, configs, `package.json`, `package-lock.json` (top level) | **REMOVED** |
| Legacy imports (`@base44/*` or similar) | none | **REMOVED** |
| Base44 SDKs | none in dependencies | **REMOVED** |
| Base44 environment variables | none (no env files; 0 env reads) | **REMOVED** |
| Base44 API usage | none (0 network calls) | **REMOVED** |
| Old generated code | Migrated to strict TypeScript with service interfaces (per project history); no generated-code markers found | **REMOVED** |
| Obsolete adapters | The current Mock/Local adapters are the prototype's own, not Base44's | n/a |
| Prototype-specific helpers | `simulateLatency`, `useSimulatedLoad`, reset tools: **PRESENT AND ACTIVE** (prototype, not Base44) | see §1 |

**Conclusion:** no Base44 runtime dependency remains (VERIFIED).

## 4. Dependency audit (brief §40; installed versions from `npm ls --depth=0`, 2026-09-24)

### 4.1 Runtime dependencies

| Package | Installed | Used? (evidence) | Notes |
|---|---|---|---|
| react / react-dom | 18.3.1 | yes (everywhere) | React 19 available (major); not required for the backend work |
| react-router-dom | 6.30.6 | yes (37 import sites) | **2 moderate advisories** (GHSA-wrjc-x8rr-h8h6 open redirect; GHSA-337j-9hxr-rhxg SSR `deserializeErrors`); fix = 7.18.4 (major). `v7_startTransition` future flag already enabled |
| framer-motion | 11.18.2 | yes (~98 imports) | Newer majors exist (package renamed "motion" upstream; confirm before upgrading) |
| lucide-react | 0.475.0 | yes (~97 imports) | Newer versions available |
| @radix-ui/react-toast | 1.2.23 | yes (1 import) | — |
| canvas-confetti | 1.9.4 | yes (3 imports; celebration in a worker) | — |
| class-variance-authority | 0.7.1 | yes (1 use, `components/ui/toast.tsx:29`) | Could be inlined; low value |
| clsx + tailwind-merge | 2.1.1 / 3.7.0 | yes (`cn` helper) | Standard pairing, not a duplicate |

### 4.2 Dev dependencies

| Package | Installed | Notes |
|---|---|---|
| vite | 8.3.0 | Current major |
| @vitejs/plugin-react | 6.1.1 | — |
| typescript | 5.9.3 | A newer major exists (per `npm outdated` in this session); upgrade separately |
| eslint / @eslint/js | 9.39.5 | ESLint 10 exists |
| typescript-eslint | 8.70.0 | — |
| eslint-plugin-react / -hooks / -refresh / unused-imports | 7.37.5 / 5.2.0 / 0.4.26 / 4.4.1 | — |
| tailwindcss | 3.4.19 | Tailwind 4 exists (major, config-format change); **don't combine with the backend work** |
| tailwindcss-animate, autoprefixer, postcss, globals, @types/* | — | — |
| baseline-browser-mapping | 2.11.25 | **Redundant** as a direct devDependency (already pulled in transitively by browserslist); candidate for removal |

- **Unused dependencies:** none confirmed; `baseline-browser-mapping` is redundant.
- **Duplicate libraries:** none (one router, one animation library, one icon set).
- **High-risk:** only the react-router advisories above (moderate).

### 4.3 Libraries needed for the TARGET (not installed in Phase 0)

| Area | Candidates (evaluate in Phase 1) |
|---|---|
| API framework | `@nestjs/core`, `@nestjs/platform-fastify`, `@nestjs/config`, `@nestjs/swagger` (OpenAPI), `@nestjs/terminus` (health), `@nestjs/throttler` or `@fastify/rate-limit`, `@fastify/helmet`, `@fastify/cookie`, `@fastify/csrf-protection` |
| Realtime | `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`, `@socket.io/redis-adapter` (or the Redis Streams adapter); client `socket.io-client` |
| Data | `prisma`, `@prisma/client`; `ioredis`; `bullmq` |
| AWS | `@aws-sdk/client-cognito-identity-provider`, `aws-jwt-verify`, `@aws-sdk/client-rekognition`, `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`, `@aws-sdk/client-sesv2`, `@aws-sdk/client-secrets-manager` |
| Google | `google-auth-library` (ID-token verification), if not delegated to Cognito |
| Payments | `razorpay` (Node SDK) or direct REST |
| Validation / contracts | `zod` (or `class-validator` + `class-transformer`); an OpenAPI → TS client generator (`openapi-typescript`, `orval`) |
| Observability | `pino` / `nestjs-pino`, `@opentelemetry/sdk-node` + auto-instrumentations |
| Frontend additions | `socket.io-client`, `aws-amplify` + `@aws-amplify/ui-react-liveness` (FaceLivenessDetector), optionally `@tanstack/react-query` |
| Testing | `vitest`, `@testing-library/react`, `@playwright/test`, `supertest` / Fastify inject, `testcontainers`, `k6` (load), `@axe-core/playwright` |

### 4.4 Libraries that should NOT be introduced

| Avoid | Why |
|---|---|
| A second client state manager without a decision (Redux, Zustand, MobX alongside a query cache) | One server-state cache + React context is enough; decide once in Phase 4 |
| Firebase / Supabase / other BaaS SDKs | Conflicts with the chosen AWS architecture and splits the source of truth |
| Any Base44 SDK | Removed legacy |
| Spotify Web Playback SDK (for now) | Policy and Premium constraints ([08](08_REALTIME_COVERAGE.md) §6) |
| Client-side TMDB calls with an embedded key | Key exposure; commercial terms |
| Payment SDKs other than Razorpay Checkout | Single provider; PCI scope |
| Moment.js-style heavy date libraries | `Intl` + small helpers suffice (already the case) |
| Anything that needs secrets in the browser | Security |
| Microservice frameworks (service mesh, gRPC) at launch | Modular monolith first ([20](20_PRODUCTION_BACKEND_ROADMAP.md) §3) |
