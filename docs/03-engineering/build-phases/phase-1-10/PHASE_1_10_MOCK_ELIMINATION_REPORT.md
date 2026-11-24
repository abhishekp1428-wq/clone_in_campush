# Phase 1–10: production mock elimination report

**Result.** The production runtime contains no mock or local implementation for
anything Phases 1–10 cover: sign-in, college and human verification, the
profile and onboarding, photos, Discover, likes, the quota, plans and matches
all come from the server. No path falls back to local or bundled data when the
server fails.

Three production mock paths remain, all outside Phases 1–10:

- inside a Duo, with its simulated partner;
- Duo music and films;
- Confessions.

Two of them block public launch: MW-032 (the Duo) and MW-034 (Confessions). See section 6.

This report checks every mock the Phase 0 audit found
([04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md](../../../05-audits-and-qa/production-audit/phase-0/04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md),
M-01 to M-56) against the code at the end of Phase 10. It also re-runs the
brief's search.

## 1. The mocks that existed at Phase 0, and where they are now

| ID | What (Phase 0) | Phase 0 class | Now | Changed in |
|---|---|---|---|---|
| M-01 | `MockOtpService`: fixed code `123456`, checked in the browser | PRODUCTION RISK | Deleted. `HttpOtpService`: the server emails and checks codes | 4 |
| M-02 | "Demo mode, use code 123456" banner | UI DEMO | Deleted | 4 |
| M-03 | Help revealed the demo code | UI DEMO | Deleted | 4 |
| M-04 | `MockGoogleAuthService`: simulated Google | PRODUCTION RISK | Deleted. Google Identity Services, and the server verifies the ID token | 4 |
| M-05 | `GoogleOAuthPopup` styled like Google's, with `googleDemoAccounts` | PRODUCTION RISK | Deleted (Google's own chooser) | 4 |
| M-06 | College = `email.endsWith(...)` in the browser | PRODUCTION RISK | Deleted. The server records membership from the proven domain | 5 |
| M-07 | `MockLivenessService`: always passes | PRODUCTION RISK | Deleted. The server runs Rekognition Face Liveness; a `local_dev` stand-in is refused outside local and test | 6 |
| M-08 | `LocalAuthService`: accounts in `localStorage` | PRODUCTION RISK | Deleted. Server sessions (HttpOnly cookie) | 4 |
| M-09 | Sign-up trusted `location.state.verifiedEmail` | PRODUCTION RISK | Deleted. The session says who is signed in | 4 |
| M-10 | Route guard = a local `onboardingComplete` boolean | PRODUCTION RISK | Guards follow the session's flags; every endpoint checks them again | 4, 6, 7 |
| M-11 | `/onboarding` open without verification | PRODUCTION RISK | `RequireHumanVerified`, and profile endpoints need a verified student | 6 |
| M-12 | `LocalProfileRepository`: everyone is a bundled student | PRODUCTION RISK | Deleted. `GET /v1/discovery/feed` and the profile view | 9 |
| M-13 | `likesUser`: fake "already likes you" | PRODUCTION RISK | Deleted. Likes received and matches are the server's | 9, 10 |
| M-14 | Static "verified" badges | PRODUCTION RISK | The card's `verified` is the server's. The bundled students' flags only illustrate the landing page | 9 |
| M-15 | pravatar/picsum faces | PRODUCTION RISK | Only on the landing and welcome illustrations (Privacy says so) | 9 |
| M-16 | "Add a demo photo" (stock faces) | PRODUCTION RISK | Deleted. Real uploads only | 8 |
| M-17 | `LocalPhotoStore`: photos in `localStorage` | PRODUCTION RISK | Deleted. S3 presigned uploads, server processing and moderation | 8 |
| M-18 | `LocalUsernameService` | PRODUCTION RISK | Deleted. `HttpUsernameService` | 7 |
| M-19 | Confessions wall seeded with invented posts | PRODUCTION RISK | **Still present** (future: roadmap 18, MW-034) | — |
| M-20 | Confession reports discarded | PRODUCTION RISK | **Still present** (as M-19) | — |
| M-21 | Profile reports "stay on your device" | PRODUCTION RISK | `POST /v1/reports`, and the copy is corrected | 9 |
| M-22 | The other person in a Duo is simulated | PRODUCTION RISK | **Still present** (future: roadmap 13–17, MW-032). Since Phase 10 the partner is a real matched student | — |
| M-23 | Partner event timer | PROTOTYPE LOGIC | **Still present** (as M-22) | — |
| M-24 | Simulation-only Duo fields | PROTOTYPE LOGIC | **Still present** (as M-22) | — |
| M-25 | The partner's hidden answers in the state | PRODUCTION RISK | **Still present** (as M-22) | — |
| M-26 | `LocalDuoSync`: an in-tab event bus | PROTOTYPE LOGIC | **Still present** (as M-22) | — |
| M-27 | Simulated presence | PROTOTYPE LOGIC | **Still present** (as M-22) | — |
| M-28 | Synthesised demo tracks | UI DEMO | **Still present**, labelled "Demo track" (future: roadmap 16) | — |
| M-29 | Canvas "screenings" | UI DEMO | **Still present**, labelled (future: roadmap 16) | — |
| M-30 | Any plan chosen for free, refilling likes | PRODUCTION RISK | Deleted. Plans come from entitlements (operator grants until payments) | 10 |
| M-31 | Quota computed on the device | PRODUCTION RISK | Deleted. `POST /v1/likes` spends atomically | 10 |
| M-32 | "Payment will be connected in the full version" | UI DEMO | Deleted. "Payments open soon", and everyone starts on Free | 10 |
| M-33 | `useSimulatedLoad` skeleton timers | PROTOTYPE LOGIC | Removed from Discover and Matches (9). **Still on the Duo home** | 9 |
| M-34 | `latency.ts` artificial delays | PROTOTYPE LOGIC | Only `LocalConfessionService` uses it (as M-19) | 4–9 |
| M-35 | Device-unique ids | PROTOTYPE LOGIC | Only for local Duo and confession items (as M-19, M-22) | — |
| M-36 | Settings toggles stored but not applied | PROTOTYPE LOGIC | Still stored, not applied (a known issue, not a mock) | — |
| M-37 | "Version 1.0 · Prototype", "A design prototype", "Developer: reset discovery demo" | UI DEMO | Corrected in the final pass: "This device: clear Duos on this device / log out and clear this device" | final |
| M-38 | Error fallback "Clear demo data" | UI DEMO | "Clear this device's Duos" | final |
| M-39 | Duo copy "answers and presence are simulated" | UI DEMO | Kept: it's the disclosure of M-22 | — |
| M-40 | "Demo track" / "demo screening" labels | UI DEMO | Kept: the disclosure of M-28 and M-29 | — |
| M-41 | Privacy and Help text written for the prototype | LEGITIMATE (for the prototype) | Rewritten phase by phase. In the final pass: likes, passes, blocks, reports and matches are on the server; plans can't be bought; a like is visible to the person liked | 4–10, final |
| M-42 | Landing "Verified campus community, college verified, human verified" | PRODUCTION RISK (untrue then) | True now (server verification, Phases 5–6) | 5, 6 |
| M-43 | Landing demo from bundled people | UI DEMO | Kept as an illustration of the product (no claims that they're real) | — |
| M-44 | Duo activity content | LEGITIMATE | Unchanged | — |
| M-45 | Onboarding and discovery configuration | LEGITIMATE | Unchanged; the server's catalogue is tested equal | 7 |
| M-46 | One college hard-coded | LEGITIMATE (single campus) | Colleges are server data (migration + CLI); the app's campus copy is marketing text | 5 |
| M-47 | `Splash` never renders | DEAD CODE | Unchanged (known issue in ARCHITECTURE.md) | — |
| M-48 | Legacy `password` field | STALE | Deleted with `LocalAuthService` | 4 |
| M-49 | Legacy `likesRemaining` migration | STALE | Deleted (the device keeps no quota) | 10 |
| M-50 | Legacy intent labels → ids | STALE | Still reads old drafts (`lib/intent.ts`); delete after launch | — |
| M-51 | `FALLBACK_PHOTO` SVG silhouette | LEGITIMATE | Unchanged (never a person) | — |
| M-52 | `PREVIEW_PLACEHOLDER_PHOTO` (a stranger's photo) | UI DEMO | Deleted | 8 |
| M-53 | `buildUserProfile` hard-coded completeness 100 | PROTOTYPE LOGIC | Deleted. Completeness is the server's | 7 |
| M-54 | Log out copied all state into the local account | PROTOTYPE LOGIC | Deleted. Log out ends the server session | 4 |
| M-55 | All domain state in `localStorage` | PRODUCTION RISK | Only settings, flags and Duos remain local (as M-22) | 4–10 |
| M-56 | Birth date, email and red flags in plaintext in `localStorage` | PRODUCTION RISK | Deleted. Server profile; red flags encrypted (AES-GCM); retired keys removed at start-up | 7 |

## 2. What each phase replaced

| Phase | Replaced in production paths |
|---|---|
| 1 | The typed API client (`services/api`: cookies, request ids, timeouts, retries, RFC 9457 errors) that every later service uses |
| 2 | The seed policy: development data refused outside local and development (`app/db/seeding.py`) |
| 3 | Configuration validation: local-only providers, keys and endpoints refused in staging and production |
| 4 | M-01 to M-05, M-08, M-09, M-48, M-54: real email codes, Google ID tokens, server sessions |
| 5 | M-06, M-46: college membership decided by the server |
| 6 | M-07, M-11: Rekognition Face Liveness decided by the server |
| 7 | M-18, M-53, M-56 and the local profile and draft: server profile, encrypted draft and red flags, server validation |
| 8 | M-16, M-17, M-52: S3 uploads, server processing and moderation |
| 9 | M-12 to M-15, M-21, M-33 (Discover and Matches): server feed, ranking, passes, undo, blocks, reports, preferences, likes received |
| 10 | M-13 (matches), M-30 to M-32, M-49: server likes, quota, plans and matches |
| Final pass | M-37, M-38, M-41: Settings, error fallback, Privacy and Help copy; `python -m app.cli seed dev` (the explicit dev seed Phase 2 promised) |

## 3. Local implementations removed from production paths

Deleted files:
- `MockOtpService`, `MockGoogleAuthService`, `GoogleAuthService`, `GoogleOAuthPopup`, `googleDemoAccounts`;
- `DomainCollegeVerificationService`, `MockLivenessService`, `LocalAuthService`;
- `LocalProfileRepository`, `LocalUsernameService`, `LocalPhotoStore` and `PhotoStore`;
- `state/onboardingDraft.ts`.

Deleted logic:
- the local deck (`buildQueue`, `matchesPreferences`, `peopleWhoLikeYou`);
- local likes and quota (`applyLike`, `likedIds`, `likeQuota`, `quotaResetsAt`, `parseLikeQuota`);
- local plan choice (`choosePlan`);
- local passes, undo, blocks and preferences;
- `buildUserProfile`, `photoStore.prune/resolve`.

Retired `localStorage` keys (accounts, drafts, photos) are deleted at start-up (`removeRetiredStorage`).

## 4. Mocks that remain only for tests (or local development)

| What | Where | Why it's safe |
|---|---|---|
| `stubApi`, `jsonResponse`, `problemResponse` | `frontend/src/test/http.ts` | Vitest only |
| Test fixtures (`publicProfile`, `photo`, …) | `frontend/src/test/fixtures.ts` | Vitest only |
| Hermetic routing (external images → a 1×1 PNG) | `frontend/e2e/support/test.ts` | Playwright only |
| API-made students for specs | `frontend/e2e/support/students.ts` | Playwright only; real API calls |
| DB factories (`make_user`, `make_profile`, `make_media`, `likeable`) | `backend/tests/**` | pytest only, truncated after each test |
| `local_dev` liveness provider | `backend/app/modules/verification/providers.py` | Refused by config outside `local`/`test`, and by its constructor |
| `local_dev` photo moderation | `backend/app/modules/media/moderation.py` | Refused by config outside `local`/`test`, and by its constructor |
| The E2E server (resets accounts, adds spec campuses) | `backend/scripts/serve_e2e.py` | Refuses to run unless the database, Redis db and bucket are the E2E ones |
| Demo students (`seed dev`) | `backend/app/dev_seed.py` | Refused outside `local`/`development`; marked `dev-seed-*`; `seed remove-dev` deletes them |
| Mailpit, RustFS | `backend/docker-compose.yml` | Local only; deployed config requires SES and S3 |

## 5. Mocks that remain on purpose, for later work

| What | Why it stays | Where it's disclosed | Tracked |
|---|---|---|---|
| Inside a Duo: `MockDuoPartnerService`, the partner scheduler, `LocalDuoSync`, simulated presence, `useSimulatedLoad` on the Duo home, local ids | Real Duos need realtime, chat and activities (roadmap 13–17), built on the server's match id | Duo settings: "In this preview, {name}'s replies, answers and presence are simulated" | MW-032 (blocks public launch) |
| Duo music and films (`MockMusicService`, `MockMovieService`, `SynthPlayer`) | No licensed provider is chosen (roadmap 16 and a product decision) | "Demo track" / "demo screening" labels | Roadmap 16 |
| Confessions (`LocalConfessionService`, bundled posts, `latency.ts`) | Roadmap 18 | **Not disclosed in the tab** | MW-034 (blocks public launch) |
| Landing and welcome illustrations (bundled students, pravatar/picsum photos) | Marketing illustration of the product | Privacy page; no claim they're real | — |
| Settings toggles stored but not applied | Features not built (theme, incognito, receipts, notifications) | ARCHITECTURE.md known issues | — |
| `lib/intent.ts` legacy labels, `Splash` | Stale and dead code, harmless | ARCHITECTURE.md | Delete after launch |

## 6. Production mock paths still present

These run in a production build today:

1. **The Duo** (M-22 to M-27, M-33 on the Duo home, M-35). A real match opens a
   Duo where the matched student's replies, answers and presence are invented
   on the device, under their name. Disclosed only inside Duo settings.
   **Blocks public launch (MW-032).**
2. **Confessions** (M-19, M-20, M-34, M-35). The wall shows bundled posts as
   if students wrote them, and posts, loves and reports stay in the browser.
   **Blocks public launch (MW-034).**
3. **Duo media** (M-28, M-29). Synthesised tracks and canvas screenings,
   labelled as demos. Honest as a feature, and not a launch blocker by itself.

None of them has a server version to fall back from: they aren't "real API,
else mock" paths, they are unbuilt features. For a public launch, either build
them or hide them (a product decision, since the nav's four tabs and the Duo are
the product's design).

## 7. The brief's search, re-run

Search terms (non-test code, both apps): `Mock`, `Local*`, `mock`, `fake`, `demo`,
`simulat*`, `hardcoded`, `sample`, `placeholder`, `localStorage`,
`sessionStorage`, `setTimeout`, `Math.random`, `Promise.resolve`, `latency`,
`123456`.

| Class | Hits |
|---|---|
| TEST-ONLY | `frontend/src/test/*`, `*.test.ts(x)`, `frontend/e2e/**`, `backend/tests/**`, `backend/scripts/serve_e2e.py` |
| LEGITIMATE STATIC CONTENT | `fake_or_spam` (a report reason), the landing page's honest-copy comment ("no zero fake profiles"), `FALLBACK_PHOTO`, `landing/**` demo illustrations, `data/demoPhotos.ts` (landing only), `data/duoActivities.ts`, `config/*` |
| LOCAL PRODUCTION IMPLEMENTATION (legitimately local) | `services/storage.ts` (settings, flags and Duos only, validated on read), `useImageFallback`, `setTimeout` for UI timers (`useTimeouts`, toasts, the quota refill wake-up, the 15 s quota retry) |
| DEVELOPMENT ONLY (refused elsewhere) | `local_dev` providers, `LocalDevCheck` (shown only when the server says the provider is `local_dev`), `app/dev_seed.py` |
| PRODUCTION RUNTIME MOCK, outside Phases 1–10 | Section 6: the Duo, Confessions, Duo media |
| STALE / DEAD CODE | `lib/intent.ts`, `pages/Splash.tsx` |
| UNKNOWN | none |

`123456` and `sessionStorage` appear nowhere in production code. `Math.random`
only keys the floating reactions in the Duo's music and movie rooms.
`Promise.resolve` only starts the onboarding photo-save chain and returns
Google's already-loaded script. No Phase 1–10 service catches an API failure
and substitutes data.
