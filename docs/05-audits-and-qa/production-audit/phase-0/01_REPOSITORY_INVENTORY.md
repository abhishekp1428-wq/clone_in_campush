# 01 · Repository Inventory

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · Campus Crush · audit date 2026-09-24
> Snapshot: branch `main` at commit `acd80f9` ("Initializing Crush", 2026-09-24 15:00 +0530) **plus an uncommitted working tree** (77 modified, 4 untracked files).
> Evidence labels (VERIFIED, PARTIALLY VERIFIED, INFERRED, UNKNOWN, MISSING, STALE, MOCKED) are defined in [00_EXECUTIVE_SUMMARY.md](00_EXECUTIVE_SUMMARY.md#evidence-labels). **CURRENT** means what exists in the repo today. **TARGET** means a proposal that is not implemented.

---

## 1. Repository shape (CURRENT, VERIFIED)

```
Campus Crush/                     ← git root (remote: github.com/Abhay-Singh01-dev/Campas-Crush.git)
├── .git/
├── docs/05-audits-and-qa/production-audit/phase-0/   ← created by this audit (documentation only)
└── frontend/                     ← the only application in the repo
    ├── public/fonts/             6 self-hosted woff2 files (Fraunces, Inter)
    ├── src/                      266 source files, 33,890 lines
    ├── index.html                entry document
    ├── package.json / package-lock.json
    ├── vite.config.ts, tsconfig*.json, tailwind.config.ts, postcss.config.js, eslint.config.js
    ├── components.json           shadcn CLI config (no runtime effect)
    ├── README.md, ARCHITECTURE.md, AGENTS.md, CLAUDE.md (→ AGENTS.md)
    └── .gitignore
```

| Expected in a production repo | Present? | Label |
|---|---|---|
| Backend service / API code | **No** | MISSING |
| Database schema / migrations | **No** | MISSING |
| Infrastructure-as-code (Terraform/CDK/CloudFormation) | **No** | MISSING |
| Container definitions (Dockerfile, compose) | **No** | MISSING |
| CI/CD workflows (`.github/workflows`) | **No** | MISSING |
| Test framework, test files, test script | **No** (`npm run test` → "Missing script") | MISSING |
| `.env` / `.env.example` / config module for env vars | **No** (0 `import.meta.env` uses) | MISSING |
| Root README | **No** (only `frontend/README.md`) | MISSING |
| `public/icons`, manifest, robots.txt | No icons, no manifest, no robots.txt | MISSING (out of scope so far by product decision) |

## 2. Git state (VERIFIED)

| Item | Finding | Risk / note |
|---|---|---|
| Branch | `main` (only branch) | Work happens directly on `main`; no PR flow yet. |
| History | 1 commit (`acd80f9`) | No history to bisect; everything since is uncommitted. |
| Working tree | 77 modified files (+1026/−474), 4 untracked: `src/components/layout/DocumentPage.tsx`, `src/pages/Guidelines.tsx`, `src/pages/Help.tsx`, `src/pages/Privacy.tsx` | **Risk:** the whole latest improvement round (passwordless login, Help/Privacy/Guidelines, accessibility) exists only in the working tree. Recommend committing it before Phase 1 (not done in Phase 0, by rule). |
| Line endings | Git warns LF → CRLF on checkout | Add `.gitattributes` (TARGET) so a backend/CI on Linux sees stable diffs. |
| Tracked vs on disk | 284 tracked; 288 on disk excluding `node_modules`, `dist`, `.git` (the 4 untracked files make the difference) | — |
| Suspicious or generated files | None tracked. `dist/` and `node_modules/` are gitignored; no build output, logs, `.DS_Store` or editor state found | VERIFIED clean |
| Secrets in tree or history | None found (see [17](17_ENVIRONMENT_AND_SECRET_AUDIT.md)) | VERIFIED |
| `.gitignore` | `node_modules/`, `dist/`, `.env`, `.env.*`, `!.env.example`, `.vscode/*`, `!.vscode/extensions.json` | Good baseline; will need backend entries (TARGET). |

## 3. File counts (VERIFIED)

| Area | Files | Lines | Notes |
|---|---:|---:|---|
| `src/app` | 4 | 233 | App root, routes, guard |
| `src/components` | 100 | 13,278 | UI; grouped by domain |
| `src/config` | 7 | 967 | Static product configuration |
| `src/data` | 8 | 2,128 | Bundled mock and demo data |
| `src/hooks` | 14 | 372 | |
| `src/landing` | 34 | 3,005 | Public website (lazy chunk) |
| `src/lib` | 23 | 2,660 | Pure logic (discovery, activities, parsing…) |
| `src/pages` | 23 | 5,008 | Route screens |
| `src/services` | 30 | 1,886 | Service interfaces, mocks, local implementations |
| `src/state` | 10 | 3,006 | App state, pure transitions, persistence |
| `src/types` | 11 | 943 | Domain types |
| `src/index.css`, `src/main.tsx` | 2 | 404 | |
| **`src` total** | **266** | **33,890** | 149 `.tsx`, 116 `.ts`, 1 `.css` |
| Repo total (excl. node_modules, dist, .git) | 288 | — | |

## 4. Configuration and tooling files

| PATH | TYPE | PURPOSE | DEPENDENCIES | USED BY | PRODUCTION RELEVANCE | STATUS |
|---|---|---|---|---|---|---|
| `frontend/package.json` | npm manifest | Scripts `dev`, `build` (`tsc -b && vite build`), `preview`, `typecheck`, `lint`, `lint:fix`; engines node ≥20.19 | — | npm | High | COMPLETE for a frontend; **no `test` script** (MISSING) |
| `frontend/package-lock.json` | lockfile | Pinned dependency tree | — | npm ci | High | VERIFIED present |
| `frontend/index.html` | HTML entry | Viewport (zoom allowed, `viewport-fit=cover`, `interactive-widget=resizes-content`), theme-color, OG tags, inline SVG favicon, 3 font preloads (`fetchpriority=low`) | `src/main.tsx` | Browser | High | COMPLETE. **No CSP meta** and no security headers (headers belong to hosting; MISSING) |
| `frontend/vite.config.ts` | build config | Vite 8 (Rolldown) with `codeSplitting` groups react / app-vendor (@radix-ui, canvas-confetti) / vendor; `@` alias | vite, @vitejs/plugin-react | build, dev | High | COMPLETE. No env handling, no proxy to an API (MISSING for TARGET) |
| `frontend/tsconfig.json` | TS solution file | References app and node projects | — | `tsc -b` | High | COMPLETE. Plain `npx tsc --noEmit` checks nothing, so always use `npm run typecheck` |
| `frontend/tsconfig.app.json` | TS config | strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `@/*` paths | — | typecheck, build | High | COMPLETE |
| `frontend/tsconfig.node.json` | TS config | Vite config typing | — | typecheck | Low | COMPLETE |
| `frontend/eslint.config.js` | lint config | Flat config: `no-explicit-any`, `consistent-type-imports`, `unused-imports`, react-hooks, react-refresh | eslint 9, typescript-eslint | `npm run lint` | Medium | COMPLETE |
| `frontend/tailwind.config.ts` | style config | Theme tokens, fonts, animations (Tailwind 3.4) | tailwindcss, tailwindcss-animate | build | Medium | COMPLETE. Known dev-server trap: config changes need a restart |
| `frontend/postcss.config.js` | build config | tailwind + autoprefixer | — | build | Low | COMPLETE |
| `frontend/components.json` | shadcn CLI config | Code generator settings only | — | none at runtime | None | STALE-ish; harmless |
| `frontend/README.md` | docs | How to run and demo flows; states "frontend-only prototype" | — | humans | Medium | ACCURATE for the prototype |
| `frontend/ARCHITECTURE.md` | docs | Structure, services, state, "Keeping it smooth", known issues | — | humans, agents | High | ACCURATE (PARTIALLY VERIFIED: spot-checked against code) |
| `frontend/AGENTS.md` / `CLAUDE.md` | agent rules | Conventions (mobile-only, strict TS, service boundaries, privacy rules for red flags/Duo/Confessions) | — | agents | High | ACCURATE; several rules must become server-enforced (see [19](19_GAP_ANALYSIS.md)) |
| `frontend/.gitignore` | VCS config | Ignores deps, build, env files | — | git | Medium | COMPLETE |
| `frontend/public/fonts/*.woff2` (6) | static assets | Self-hosted Fraunces and Inter (latin, latin-ext, italic) | `src/index.css` `@font-face` | browser | Medium | COMPLETE; licence files not bundled (UNKNOWN; both fonts are OFL per their upstream projects, so confirm and add the licence texts) |

## 5. Source inventory: architecture-significant files (per file)

### 5.1 `src/app` (entry, routing, guard)

| PATH | TYPE | PURPOSE | DEPENDENCIES | USED BY | PRODUCTION RELEVANCE | STATUS |
|---|---|---|---|---|---|---|
| `src/main.tsx` | entry | `createRoot` → `<App/>`, imports `index.css` | react-dom | `index.html` | High | COMPLETE |
| `src/app/App.tsx` | root | `AppProvider` → `MotionConfig` → `BrowserRouter` → `Surface` (landing when `/` and not onboarded, otherwise `MobileFrame` + lazy `AppScreens`) | state, landing (lazy), AppScreens (lazy) | main | High | COMPLETE for the prototype; **no session bootstrap** (MISSING) |
| `src/app/AppScreens.tsx` | router | 22 route patterns, `ErrorBoundary` with a "Clear demo data" fallback, Toaster | pages, RequireOnboarding | App | High | PARTIAL: public `/onboarding`; the Splash route never renders (DEAD) |
| `src/app/RequireOnboarding.tsx` | guard | Redirects to `/welcome` unless `onboardingComplete` | useApp | AppScreens | **Critical** | PRODUCTION RISK: the guard is a localStorage boolean, with no auth |
| `src/app/routes.ts` | constants | `ROUTES` + `duoPath`, `duoChatPath`, `duoMomentsPath`, `duoRoomPath`, `duoActivityPath` | types | everywhere | High | COMPLETE |

### 5.2 `src/services` (interfaces, mocks, local implementations)

| PATH | TYPE | PURPOSE | DEPENDENCIES | USED BY | PRODUCTION RELEVANCE | STATUS |
|---|---|---|---|---|---|---|
| `services/index.ts` | composition root | Instantiates every service (Mock/Local implementations) | all services, `data/profiles`, `data/confessions`, `config/campus` | UI, state | **Critical** | Wiring point for TARGET swaps |
| `services/storage.ts` | module | localStorage wrapper; keys `campus_crush_state_v1`, `_accounts_v1`, `_onboarding_draft_v1`, `_photos_v1`, `_confessions_v1` | window.localStorage | state, local services | Critical (CURRENT system of record) | PROTOTYPE LOGIC. Replace with an API client (TARGET) |
| `services/latency.ts` | helper | `simulateLatency(ms)` | — | 6 services | None | PROTOTYPE LOGIC (delete in TARGET) |
| `services/auth/AuthService.ts` | interface | `openAccount`, `findAccount`, `saveProfile`, `saveProgress`, `forgetAll` | types | AppProvider | Critical | Interface exists; **shape unsuitable** (no sessions or tokens) |
| `services/auth/LocalAuthService.ts` | local impl | Accounts array in localStorage; "restore" = copy saved state | storage, parse, latency | index | Critical | MOCKED / PRODUCTION RISK |
| `services/otp/OtpService.ts` | interface | `sendCode`, `resendCode`, `verifyCode(email, code): Promise<boolean>`, optional `demoCode` | — | OtpStep, SignUp, Login, Help | Critical | Interface exists; boolean result is not production-shaped |
| `services/otp/MockOtpService.ts` | mock | Fixed code `123456`, 120 s lifetime, no email sent | latency | index | Critical | MOCKED / PRODUCTION RISK |
| `services/google/GoogleAuthService.ts` | interface | `startSignIn()` → `GoogleSignInSession.connect/connectAccount` | — | SignUpScreen | High | Interface exists |
| `services/google/MockGoogleAuthService.ts` | mock | Simulated connection; the first "another account" attempt fails on purpose | latency | index | High | MOCKED |
| `services/college/CollegeVerificationService.ts` | interface | `isCollegeEmail`, `verifyGoogleAccount` | — | SignUp, Login | Critical | Interface exists |
| `services/college/DomainCollegeVerificationService.ts` | local impl | `endsWith("@" + domain)` in the browser | latency | index | Critical | PRODUCTION RISK (client-side check only) |
| `services/liveness/LivenessService.ts` | interface | `runChallenge(stream, {onStep,onPass,onFail})` | — | CameraStep | Critical | Interface does not fit Rekognition's session model (see [05](05_SERVICE_ADAPTER_AUDIT.md)) |
| `services/liveness/MockLivenessService.ts` | mock | Fixed ~9.7 s timeline (6 steps + 250 ms); always passes; the camera stream is ignored | — | index | Critical | MOCKED / PRODUCTION RISK |
| `services/profiles/ProfileRepository.ts` | interface | **sync** `list()`, `getById()` | types | Discover, Matches, Welcome, Settings, AppProvider, DuoLayout | Critical | Interface exists; sync signature can't be kept |
| `services/profiles/LocalProfileRepository.ts` | local impl | Serves the 14 bundled `PROFILES` | data/profiles | index | Critical | MOCKED / PRODUCTION RISK |
| `services/photos/PhotoStore.ts` | interface | **sync** `save(dataUrl)`, `resolve(src)`, `prune()` | — | PhotoGrid, EditProfile, useImageFallback | High | Sync signature can't be kept |
| `services/photos/LocalPhotoStore.ts` | local impl | Data URLs in localStorage under `local-photo:<id>`; ids from `Math.random` | storage | index | High | PRODUCTION RISK |
| `services/username/UsernameService.ts` | interface | `check(handle)`, `suggest(name)` | — | UsernameField | High | Interface OK |
| `services/username/LocalUsernameService.ts` | local impl | "Taken" = bundled handles + confession authors + reserved list | latency | index | High | PRODUCTION RISK (no global uniqueness) |
| `services/confessions/ConfessionService.ts` | interface | `list`, `post`, `toggleLove`, `remove`, `report(id, reason)` | types | useConfessions | High | Interface mostly OK (no pagination) |
| `services/confessions/LocalConfessionService.ts` | local impl | Bundled seed wall + this device's posts, loves, hides; **report reason discarded** | storage, data/confessions | index | High | PRODUCTION RISK |
| `services/duo/DuoSync.ts` | interface | In-process pub/sub of `DuoEvent` | types | AppProvider, useDuoEvents, useRoomPresence | High | Keep as the realtime seam |
| `services/duo/LocalDuoSync.ts` | local impl | In-tab event bus | — | index | High | PROTOTYPE LOGIC |
| `services/duo/DuoPartnerService.ts` | interface | The simulated *other person* (pace, answers, replies, reactions, invitations) | data | AppProvider, DuoLayout, ChoiceGame, MovieRoom | Critical | Must be **deleted** in TARGET (the partner is a real user) |
| `services/duo/MockDuoPartnerService.ts` | mock | Deterministic `stableHash`-driven partner behaviour | data/partnerScripts, data/duoActivities, data/music, data/movies | index | Critical | MOCKED / PRODUCTION RISK |
| `services/music/MusicService.ts` | interface | `catalog`, `track`, `player: MusicPlayer`, `sourceLabel` | SynthPlayer types | MusicRoom, SongSwap, lib/media | Medium | Interface OK; provider decision pending |
| `services/music/MockMusicService.ts` | mock | Fictional tracks played by `SynthPlayer` | data/music | index | Medium | UI DEMO |
| `services/movie/MovieService.ts` | interface | `catalog`, `movie`, `player: ScreeningPlayer`, `sourceLabel` | — | MovieRoom | Medium | Interface OK; provider decision pending |
| `services/movie/MockMovieService.ts` | mock | Fictional films; canvas "screenings" | data/movies | index | Medium | UI DEMO |
| `services/audio/SynthPlayer.ts` | utility | Web Audio synthesiser (tracks and scores) | Web Audio API | music/movie mocks | Low | UI DEMO |

### 5.3 `src/state` (state and domain rules)

| PATH | TYPE | PURPOSE | USED BY | PRODUCTION RELEVANCE | STATUS |
|---|---|---|---|---|---|
| `state/AppProvider.tsx` (1,015 lines) | React provider | Owns all app state; ~60 actions (see [07](07_API_COVERAGE_MATRIX.md) §2); persists to localStorage; runs the simulated-partner timer (`applyDue`/`nextDueAt`) and publishes `DuoEvent`s | every screen | Critical | PROTOTYPE LOGIC. In TARGET it becomes a thin client cache over the API and socket |
| `state/app-context.ts` | types | `AppContextValue`, the de-facto command surface of the product | provider, `useApp` | Critical | Maps 1:1 onto the future API commands |
| `state/useApp.ts` | hook | Context accessor | UI | Low | COMPLETE |
| `state/persistence.ts` | module | `PersistedAppState` (`onboardingComplete`, `currentUser`, `settings`, `activeAccountEmail`, `signupDraft`, `plan`, `social`), `parseAppState` | provider, login restore | Critical | PRODUCTION RISK (system of record in the browser) |
| `state/onboardingDraft.ts` | module | Onboarding draft (phase, stepIndex, data) in localStorage; resume on refresh | Onboarding | Medium | Can stay client-side (TARGET: optional server draft) |
| `state/social.ts` | pure rules | Like, pass, undo, hide, block, unblock, unmatch, mute, seen, messages, scheduler entry points | provider | **Critical** | The business rules the server must own (see [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §4) |
| `state/duo/model.ts` | pure rules | `duoIdFor`, `newDuo`, `withRun`, `withMoment`, `schedule` | social, duo/* | High | Rules move server-side |
| `state/duo/rooms.ts` | pure rules | Rooms, queue, reactions, invitations (24 h TTL), moments from rooms | provider | High | Rules move server-side |
| `state/duo/activities.ts` | pure rules | start → answer → reveal → complete; moments from activities | provider | High | Rules move server-side |
| `state/duo/scheduler.ts` | simulation | Applies due partner events (replies, reads, joins, reactions, invitations) | social | High | PROTOTYPE LOGIC (delete in TARGET) |

### 5.4 `src/types` (domain model as written today)

| PATH | PURPOSE | STATUS |
|---|---|---|
| `types/profile.ts` | `DiscoveryProfile` (includes `likesUser` and binary `gender`), `Prompt`, `ProfileId` | PRODUCTION RISK: `likesUser` must never be in a client DTO |
| `types/user.ts` | `UserProfile` (private `redFlags`/`customRedFlag`, `birthday`, `age`, `email?`, `preferences`, `completeness`), `SignupDraft`, `AccountSummary` (`progress: unknown`) | Needs a public/private DTO split |
| `types/onboarding.ts` | 16 step keys, `IdentityValue`, `IntentId`, `RedFlagId`, `OnboardingData/Draft` | COMPLETE for the prototype |
| `types/preferences.ts` | `GenderPreference`, `DiscoveryFilters`, `AppSettings` (appearance, notifications, readReceipts, incognito) | Settings are placebo today |
| `types/plan.ts` | `PlanId`, `Plan`, `LikeQuota` | Server-owned in TARGET |
| `types/duo.ts` | Duo aggregate: rooms (7), activities (10), runs, messages, moments, invitations, presence, simulation fields | Mixes per-viewer, shared and simulation-only data |
| `types/duoEvents.ts` | `DuoEvent` union (11 events), the future socket vocabulary | Keep and extend |
| `types/confession.ts`, `types/music.ts`, `types/movie.ts`, `types/index.ts` | Confession, media and barrel types | OK |

### 5.5 `src/config` (static configuration)

| PATH | PURPOSE | Production classification (see [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §5) |
|---|---|---|
| `config/campus.ts` | `COLLEGE_NAME` "MITS Gwalior", `CAMPUS_CITY` "Gwalior", `NEARBY_CITIES`, `COLLEGES`, **`COLLEGE_EMAIL_DOMAIN` "mitsgwl.ac.in"**, labels | DATABASE DATA (College, CollegeDomain) plus CLIENT CONSTANTS for copy |
| `config/plans.ts` | Free ₹0 7/week; Crush+ ₹29/week 25/week; Crush+ Monthly ₹99/month 100/month | SERVER CONSTANTS/DB (prices, allowances) and Razorpay plan ids |
| `config/onboarding.ts` (567 lines) | Step order, option lists, limits, prompts, copy | CLIENT CONSTANTS **mirrored** as SERVER CONSTANTS for validation |
| `config/discovery.ts` | Filter groups, `EMPTY_FILTERS` | CLIENT + SERVER CONSTANTS |
| `config/signup.ts` | `OTP_CODE_LENGTH` 6, `RESEND_COOLDOWN_S` 24 | SERVER/provider CONFIGURATION |
| `config/activities.ts`, `config/rooms.ts` | Activity and room metadata (names, icons, copy) | CLIENT CONSTANTS |

### 5.6 `src/data` (bundled data)

| PATH | Lines | Contents | Classification |
|---|---:|---|---|
| `data/profiles.ts` | 486 | 14 fictional students (7 `likesUser: true`, 2 `verified: false`), photos from pravatar/picsum | PRODUCTION RISK (mock people) |
| `data/demoPhotos.ts` | 61 | pravatar and picsum URL builders, demo pools, `PROFILE_PHOTO_CHOICES`, remote `PREVIEW_PLACEHOLDER_PHOTO`, inline-SVG `FALLBACK_PHOTO` | Mixed (see [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md)) |
| `data/confessions.ts` | 106 | Seed wall, `CONFESSION_AUTHORS` | PRODUCTION RISK (fabricated posts and love counts) |
| `data/duoActivities.ts` | 752 | Choice questions, Our Questions, Campus Memory, Bingo, Hangout steps | LEGITIMATE STATIC CONTENT (candidate for a content table) |
| `data/partnerScripts.ts` | 259 | Simulated partners' answers and replies | PROTOTYPE LOGIC (delete) |
| `data/music.ts` | 228 | Fictional track catalogue, `STARTER_QUEUE` | UI DEMO |
| `data/movies.ts` | 225 | Fictional film catalogue, `MOVIE_PICK_OPTIONS` | UI DEMO |
| `data/googleDemoAccounts.ts` | 11 | Fictional Google accounts for the simulated chooser | PRODUCTION RISK if shipped |

### 5.7 `src/lib` (pure logic)

| PATH | PURPOSE | TARGET owner |
|---|---|---|
| `lib/discovery.ts` | `matchesPreferences`, `peopleWhoLikeYou` (uses `likesUser`), `buildQueue` (hidden relevance + stable tiebreak), card variants | Server `discovery` (queue); client keeps card variants |
| `lib/sharedContext.ts` | Shared signals ("why you're seeing them") and relevance weights | Server computes; client renders |
| `lib/likeQuota.ts` | Weekly (7 days) / "monthly" (30 days rolling) refresh-on-read | Server `matching` |
| `lib/onboarding.ts` | `isStepComplete` rules, `MIN_AGE` 18, `buildUserProfile` (hard-codes `completeness: 100`, `preferences: ["everyone"]`), `buildProfilePreview` (excludes red flags) | Validation mirrored server-side |
| `lib/username.ts` | Handle shape rules (3–20 characters) | Mirrored server-side |
| `lib/confessions.ts` | 10–280 characters; blocks @handles, emails, 10-digit phones | Mirrored server-side + moderation |
| `lib/activities.ts`, `lib/duo.ts`, `lib/duoRecommendations.ts` | Activity derivations, match sections, presence (simulated), recommendations | Split: server state, client derivations |
| `lib/parse.ts`, `lib/parseDuo.ts` (421 lines) | Runtime validation of stored JSON | Pattern reused for API response validation (TARGET: zod/OpenAPI types) |
| `lib/intent.ts` | Legacy intent-label migration | STALE after launch |
| `lib/ids.ts` | `newId(prefix, now)` (not globally unique) | Server-generated ids in TARGET |
| `lib/hash.ts` | FNV-1a `stableHash` | Client (UI determinism) |
| `lib/image.ts` | Client photo prep: EXIF-upright decode, ≤1080 px edge, JPEG 0.82 stepping down to ~350 KB, ≤25 MB input | Keep as pre-upload compression; the server must re-validate |
| `lib/date.ts`, `lib/place.ts`, `lib/media.ts`, `lib/motion.ts`, `lib/idle.ts`, `lib/array.ts`, `lib/utils.ts`, `lib/customAnswers.ts` | Utilities | Client |

### 5.8 `src/hooks`

| PATH | PURPOSE | Notes |
|---|---|---|
| `hooks/useSimulatedLoad.ts` | Fake skeleton timer (Discover, Matches, DuoHome) | PROTOTYPE LOGIC (replace with real request state) |
| `hooks/useConfessions.ts` | Loads, posts, loves, removes, reports confessions | **No error handling, no rollback** |
| `hooks/useDuoEvents.ts`, `hooks/useRoomPresence.ts` | Subscribe to `DuoSync` | Keep; the source becomes the socket |
| `hooks/useOverlayParam.ts` | `?view=` overlay routing | Keep |
| `hooks/useImageFallback.ts` | Resolves `local-photo:` refs; falls back to an inline SVG | Adapt to CDN URLs |
| `hooks/useCustomOptions.ts`, `useBackNavigation.ts`, `useDeferredMount.ts`, `useMediaPlayers.ts`, `useScrolledPast.ts`, `useScrollLock.ts`, `useStableCallback.ts`, `useTimeouts.ts` | UI utilities | Client |

### 5.9 `src/pages` (23 files): see [02_PAGE_AND_ROUTE_COVERAGE.md](02_PAGE_AND_ROUTE_COVERAGE.md) for the per-page matrix

`Splash` (dead), `Welcome`, `auth/SignUpScreen`, `auth/LoginScreen`, `Onboarding`, `Discover`, `Matches`, `Confessions`, `Profile`, `EditProfile`, `Settings`, `Preferences`, `Plan`, `Help`, `Privacy`, `Guidelines`, `NotFound`, `duo/DuoLayout`, `duo/DuoHome`, `duo/DuoChat`, `duo/DuoMoments`, `duo/DuoRoom`, `duo/DuoActivity`.

## 6. Source inventory: grouped directories

| Directory | Files | Purpose | Production relevance | Status |
|---|---:|---|---|---|
| `components/auth` | 2 | `AuthShell`, `TextField` | Keep | COMPLETE (UI) |
| `components/brand` | 2 | `Logo`, `GoogleIcon` (used on the *simulated* Google control) | Keep; Google branding must follow Google's guidelines once real | UI |
| `components/confessions` | 3 | Composer (guard vs @handles and contacts), card, actions sheet (report/delete) | Needs API errors and moderation states | UI; data mocked |
| `components/discovery` | 14 | Deck, cards (4 variants), detail, MatchMoment, likes rail and sheet, filters, intro, pass toast | Needs pagination, errors and server outcomes | UI; data mocked |
| `components/duo/**` | 31 | Duo header and settings; home (hero, experiences, invitations, moments wall); activities (8 screens covering 10 kinds); rooms (music, movie, games, campus); moments | Needs realtime and server state | UI; the partner is simulated |
| `components/layout` | 5 | `AppShell` (4-tab nav), `MobileFrame`, `DocumentPage`, `ScrollToTop` | Keep | COMPLETE |
| `components/motion` | 3 | `Aurora`, `RevealText`, `Rise` | Keep | COMPLETE |
| `components/onboarding` | 17 | 16-step flow, `PhotoGrid`, `PlanScreen`, `Celebration`, username field | Needs server validation, upload and errors | UI; local |
| `components/plan` | 1 | `PlanCard` | Needs checkout | UI; no payment |
| `components/safety` | 2 | `SafetySheet`, `SafetyFlows` (report reasons, block, confirm) | Needs server enforcement | UI; reports discarded |
| `components/signup` | 9 | Join form, OTP step (shows the demo code), Google popup (simulated), camera and liveness, verified screens | Needs Cognito, Google and Rekognition | UI; flows mocked |
| `components/ui` | 11 | BottomSheet, toast (Radix), ErrorBoundary, Photo/SafeImage, AddOwn, Feedback skeletons, SelectionFill, Bits | Keep | COMPLETE |
| `landing/**` | 34 | Public website: nav, hero, stories (Discover, Match, Duo, Shared, Moments, Campus), Duo rooms tour, How it works, Safety, Plans, final CTA, footer; builds its demo from bundled data | See [02](02_PAGE_AND_ROUTE_COVERAGE.md) §4 (claims audit) | UI; static |

## 7. Application entry trace (CURRENT, VERIFIED)

```mermaid
flowchart TD
  A["index.html<br/>viewport, OG tags, font preloads"] --> B["src/main.tsx<br/>createRoot(App)"]
  B --> C["App.tsx: AppProvider<br/>loadAppState() from localStorage key campus_crush_state_v1"]
  C --> D["MotionConfig reducedMotion=user"]
  D --> E["BrowserRouter v7_startTransition"]
  E --> F{"Surface: pathname === '/'<br/>and !onboardingComplete?"}
  F -- yes --> G["Lazy LandingPage chunk<br/>prefetches AppScreens when idle"]
  F -- no --> H["MobileFrame + lazy AppScreens"]
  H --> I["ErrorBoundary + Routes"]
  I --> J["Public: /welcome /signup /login /onboarding /help /privacy /guidelines"]
  I --> K{"RequireOnboarding:<br/>onboardingComplete flag?"}
  K -- false --> L["Navigate /welcome"]
  K -- true --> M["AppShell tabs: / (index) /discover /matches /confessions /profile …"]
  K -- true --> N["/duo/:duoId (DuoLayout) + chat, moments, room/:room, play/:activity"]
  I --> O["* → NotFound"]
```

**Session initialisation: MISSING.** Nothing asks a server who the user is. "Signed in" means `onboardingComplete === true` in localStorage (VERIFIED by probe: editing storage changes what the app believes; see [11](11_SECURITY_AUDIT.md)).

## 8. Base44 remnants (VERIFIED)

| Search | Result | Status |
|---|---|---|
| `base44`, `Base44` in `src/`, configs, `package.json`, lockfile | 0 code references; mentioned only in historical notes/docs | **REMOVED** |
| Base44 SDK packages | None in `package.json` or the lockfile's top level | **REMOVED** |
| Base44 environment variables | None (no env files, 0 `import.meta.env`) | **REMOVED** |
| Base44-generated structure | Replaced by the strict-TS service architecture | **REMOVED** |
