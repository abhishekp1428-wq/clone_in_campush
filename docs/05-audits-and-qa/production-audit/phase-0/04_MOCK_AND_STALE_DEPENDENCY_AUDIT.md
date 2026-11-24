# 04 · Mock, Local and Stale Dependency Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Classes (from the brief): **LEGITIMATE TEST DATA · LEGITIMATE STATIC CONTENT · UI DEMO · PROTOTYPE LOGIC · PRODUCTION RISK · STALE CODE · DEAD CODE · UNKNOWN**.
> Nothing was deleted or changed in Phase 0. Every line reference is to the working tree on 2026-09-24.

## 1. Search log (VERIFIED with ripgrep over `frontend/src`, excluding `node_modules`)

| Term / pattern | Hits | Meaningful result |
|---|---:|---|
| `Mock[A-Z]` (classes) | 6 classes | `MockOtpService`, `MockGoogleAuthService`, `MockLivenessService`, `MockDuoPartnerService`, `MockMusicService`, `MockMovieService` |
| `Local[A-Z]` (implementations) | 6 classes | `LocalAuthService`, `LocalProfileRepository`, `LocalPhotoStore`, `LocalUsernameService`, `LocalConfessionService`, `LocalDuoSync` (+ `DomainCollegeVerificationService`) |
| `demo` / `Demo` / `DEMO` | ~95 lines | Demo code, demo photos, demo media labels, reset tools, prototype copy (all itemised below) |
| `simulat*` / `Simulat*` | ~45 lines | Simulated partner, latency, loading, Google, liveness |
| `prototype` / `Prototype` | 14 lines | Copy and code comments marking prototype-only code |
| `fake` | 2 | Report reason "Fake profile or spam"; a comment. Neither is a mock |
| `dummy`, `fixture`, `stub`, `temporary`, `hardcoded`, `TODO`, `FIXME`, `HACK`, `XXX` | **0** | No TODO/FIXME debt markers exist |
| `sample` | SynthPlayer `sampleRate` only | not a mock |
| `seed` / `SEED` | 75 in 11 files | Confession seed wall, picsum seeds, deterministic partner seeds |
| `placeholder` | ~60 | Input placeholders (legitimate) + remote `PREVIEW_PLACEHOLDER_PHOTO` (UI DEMO) |
| `Math.random()` | 3 | `LocalPhotoStore.ts:14` (ids), `MusicRoom.tsx:74` and `MovieRoom.tsx:269` (reaction-bubble keys) |
| `setTimeout` / `setInterval` | many | UI timers (legitimate) + simulation timers (itemised) |
| `localStorage` / `sessionStorage` / `indexedDB` / cookies | localStorage only, via `services/storage.ts` | 5 keys (§4). No sessionStorage, IndexedDB or cookies |
| `Promise.resolve(` | **0** | Fake async is done with `simulateLatency` instead |
| `fetch(` / `XMLHttpRequest` / `WebSocket` / `axios` | **0** | No network code at all |
| `import.meta.env` / `process.env` | **0** | No environment configuration |
| `base44` | 0 in code | REMOVED (see [18](18_TECHNICAL_DEBT_AND_DEAD_CODE.md)) |

## 2. Mock and local inventory (every production-relevant occurrence)

| ID | File : line | What it is | Class | Why it matters | TARGET action | Phase |
|---|---|---|---|---|---|---|
| M-01 | `services/otp/MockOtpService.ts:6,13,27` | Fixed code `123456`; `verifyCode` compares in the browser; exposes `demoCode` | **PRODUCTION RISK** | Anyone can "verify" any college address | Cognito EMAIL_OTP via backend (A1–A3) | 5 |
| M-02 | `components/signup/OtpStep.tsx:312-316` | Banner "Demo mode — no email is sent. Use code 123456" (renders only when `demoCode` is set) | UI DEMO | Hides itself automatically once the real service has no `demoCode` | Remove the `demoCode` field from the interface | 5 |
| M-03 | `pages/Help.tsx:30-33` | FAQ reveals the demo code when set | UI DEMO | Same | Rewrite the FAQ | 5 |
| M-04 | `services/google/MockGoogleAuthService.ts:1-35` | Simulated Google sign-in; the first "another account" attempt fails on purpose | **PRODUCTION RISK** | No Google identity is ever proven | Google via Cognito federation or GIS + server ID-token verification (A4) | 6 |
| M-05 | `components/signup/GoogleOAuthPopup.tsx:25,102,172`; `data/googleDemoAccounts.ts:7-9` | A popup **styled like Google's own OAuth window** listing fictional accounts. The data file includes a named student-format `@mitsgwl.ac.in` address that looks like a real person's (value not reproduced here) | **PRODUCTION RISK** | Imitating a third party's login UI must never ship. The data file also puts personal-looking data in source | Delete both; use Google's real flow and button branding | 6 |
| M-06 | `services/college/DomainCollegeVerificationService.ts:17-23` | College membership = `email.endsWith("@mitsgwl.ac.in")` in the browser; `verifyGoogleAccount` is the same check after 900 ms | **PRODUCTION RISK** | Membership is decided client-side | Server allow-list (`CollegeDomain`) + Google `hd` + `email_verified` | 6 |
| M-07 | `services/liveness/MockLivenessService.ts:1-58` | Fixed ~9.7 s timeline; always passes; the stream is ignored | **PRODUCTION RISK** | "Human verified" is untrue | Rekognition Face Liveness session flow (V2, V3) | 7 |
| M-08 | `services/auth/LocalAuthService.ts:1-92` | Accounts array in localStorage; `findAccount(email)` returns the whole saved account | **PRODUCTION RISK** | Any device can restore any locally stored account by email | Server users + Cognito sessions | 5 |
| M-09 | `pages/auth/SignUpScreen.tsx:46-48,59-64`; `pages/auth/LoginScreen.tsx:178` | Sign-up trusts `location.state.verifiedEmail` as proof the email was verified | **PRODUCTION RISK** | Router state is client-writable (`history.pushState`) | Verification lives in the server session, never in navigation state | 5 |
| M-10 | `app/RequireOnboarding.tsx:6-9` | Route guard = `onboardingComplete` boolean | **PRODUCTION RISK** | A localStorage edit unlocks the app | Session-based guard + server 401/403 | 4–5 |
| M-11 | `app/AppScreens.tsx:43`; `pages/Onboarding.tsx` | `/onboarding` is public; no verification precondition (**probe VERIFIED**) | **PRODUCTION RISK** | Verification can be skipped entirely | Server requires verified email + liveness before PR3 | 5–8 |
| M-12 | `services/profiles/LocalProfileRepository.ts`; `services/index.ts:40-42`; `data/profiles.ts` | Every person in the app is one of 14 bundled fictional students | **PRODUCTION RISK** | Production user data would still come from mock data | REST repository (D1, PR6) | 9–10 |
| M-13 | `types/profile.ts:44`; `data/profiles.ts:92…482` (`likesUser`) | Static "already likes you" flag drives matching and Likes You | **PRODUCTION RISK** | Would leak who likes whom if ever serialised; matching is fake | Delete the field; compute from `Like` rows server-side | 10–11 |
| M-14 | `data/profiles.ts:91…481` (`verified`); `components/onboarding/StudyStep.tsx:63` | Verification badges are static flags (2 of 14 false). The onboarding "Verified" badge is `data.college === COLLEGE_NAME` | **PRODUCTION RISK** | Badges not backed by any verification | Badge derived from server `Verification` records | 6–7 |
| M-15 | `data/demoPhotos.ts:5,7,10-12` | Faces from `i.pravatar.cc`, lifestyle photos from `picsum.photos` | **PRODUCTION RISK** | Real people's faces presented as fictional students; third-party hosts at runtime | Remove from production builds; owned assets for marketing | 10 |
| M-16 | `components/onboarding/PhotoGrid.tsx:48-50,207-211`; `components/onboarding/QuestionStep.tsx:17,244`; `pages/EditProfile.tsx:30`; `data/demoPhotos.ts:18-44` | "Add a demo photo" and Edit-profile "Add" cycle through stock faces | **PRODUCTION RISK** | A real user could present a stranger's face as their own (catfishing) | Remove; uploads only | 8 |
| M-17 | `services/photos/LocalPhotoStore.ts:1,14,51-61` | Photos as JPEG data URLs in localStorage; `Math.random` ids | **PRODUCTION RISK** | Photos never leave the device; no moderation | S3 presigned upload + processing (M1–M4) | 8 |
| M-18 | `services/username/LocalUsernameService.ts:23,34,39`; `services/index.ts:44-47` | "Taken" = bundled handles + confession authors + reserved words | **PRODUCTION RISK** | No global uniqueness | PR1/PR2 + DB unique index | 9 |
| M-19 | `services/confessions/LocalConfessionService.ts:1,75-99`; `data/confessions.ts` | Seeded wall with fabricated love counts, dated relative to the first visit | **PRODUCTION RISK** | Fabricated social activity shown as real | Server wall (CF1–CF4); no seed content in production | 18 |
| M-20 | `services/confessions/LocalConfessionService.ts:124-129` | `report(id, reason)` discards the reason; hides locally | **PRODUCTION RISK** | Abuse reports go nowhere | R1 → moderation queue | 12 |
| M-21 | `components/safety/SafetyFlows.tsx:26,101` | Profile reports "stay on your device" | **PRODUCTION RISK** | Same | R1 → moderation queue | 12 |
| M-22 | `services/duo/MockDuoPartnerService.ts:143`; `data/partnerScripts.ts`; `services/index.ts:48` | The entire other person in a Duo is simulated (answers, replies, reactions, invitations) | **PRODUCTION RISK** | The core product has no real second user | Delete; the real partner arrives via realtime | 13–16 |
| M-23 | `state/duo/scheduler.ts`; `state/social.ts:356-380`; `state/AppProvider.tsx:194` | Timer applies the simulated partner's due events | PROTOTYPE LOGIC | Must disappear with M-22 | Delete | 13–16 |
| M-24 | `types/duo.ts:91-96,281,291,319-341,368-377` | Simulation-only fields (`pendingReply`, `partnerReplies`, `partnerEvents`, `partnerRoom`, `partnerListening`, `partnerWatching`) | PROTOTYPE LOGIC | Mixed into the persisted domain model | Remove from the domain type; presence comes from realtime | 13 |
| M-25 | `services/duo/DuoPartnerService.ts:30-33`; run types in `types/duo.ts` | The partner's hidden answers (`lieIndex`, `answer`, `theirs`) sit in the client before reveal | **PRODUCTION RISK** | Answer leakage and cheating once real | Sealed answers server-side; reveal endpoint (AC3) | 15 |
| M-26 | `services/duo/LocalDuoSync.ts` | In-tab event bus | PROTOTYPE LOGIC | Right seam, wrong transport | Keep the `DuoSync` interface; Socket.IO implementation | 13 |
| M-27 | `lib/duo.ts:274-281` | Presence derived from simulated "pace" | PROTOTYPE LOGIC | Fake online/away | Server presence (Redis) | 13 |
| M-28 | `services/music/MockMusicService.ts:6-9`; `services/audio/SynthPlayer.ts`; `data/music.ts` | Fictional tracks synthesised in the browser; labelled "Demo track · made in your browser" | UI DEMO | Honest demo; not a product | Provider decision ([09](09_EXTERNAL_INTEGRATION_MATRIX.md)) | 16 |
| M-29 | `services/movie/MockMovieService.ts:10,111,122-125`; `data/movies.ts`; `components/duo/rooms/movie/Screening.tsx` | Fictional films; canvas "screenings"; labelled "Demo screening · drawn in your browser" | UI DEMO | Honest demo; not a product | Provider decision | 16 |
| M-30 | `config/plans.ts`; `state/app-context.ts:37-38`; `state/AppProvider.tsx:313-324`; `pages/Plan.tsx:77-84`; `pages/Onboarding.tsx:217` | Any plan is chosen for free, **and each choice refills likes to the plan's full allowance** | **PRODUCTION RISK** | Entitlement spoofing (probe VERIFIED) and an unlimited-likes loop | Server entitlements + Razorpay | 11, 20 |
| M-31 | `lib/likeQuota.ts`; `state/social.ts:127-151` | Quota computed and decremented client-side; stored locally | **PRODUCTION RISK** | 9999 likes by editing storage (probe VERIFIED) | `QuotaPeriod` + atomic decrement | 11 |
| M-32 | `components/onboarding/PlanScreen.tsx:10,55`; `pages/Plan.tsx:77` | Demo confirmation; "Payment will be connected in the full version." | UI DEMO | Honest copy | Replace with checkout | 20 |
| M-33 | `hooks/useSimulatedLoad.ts:11`; used at `Discover.tsx:70`, `Matches.tsx:62`, `DuoHome.tsx:79` | Fake skeleton timers | PROTOTYPE LOGIC | Loading is not tied to data | Real request status | 4 |
| M-34 | `services/latency.ts:2` (used by OTP, Google, College, Username, Confessions, Auth) | Artificial delays | PROTOTYPE LOGIC | — | Delete | 4–18 |
| M-35 | `lib/ids.ts` `newId`; `state/social.ts:286` | Device-unique ids for messages, runs and posts | PROTOTYPE LOGIC | Collide across users | Server ids (UUIDv7/ULID) + client idempotency keys | 13 |
| M-36 | `pages/Settings.tsx:252-308`; `state/persistence.ts:53-63` | Incognito, read receipts, 4 notification toggles and dark theme are stored but **never applied** | PROTOTYPE LOGIC | Placebo privacy controls mislead users | Implement or hide | 19 |
| M-37 | `pages/Settings.tsx:326,345,358-380` | "Version 1.0 · Prototype", "A design prototype", "reset discovery demo", "erase all demo data" | UI DEMO | Developer tools in the user UI | Remove or gate to non-production | 23 |
| M-38 | `app/AppScreens.tsx:79-102` | Error fallback offers "Clear demo data" (`resetDiscoveryDemo`) | UI DEMO | Would wipe real state in production | Error reporting + reload only | 4 |
| M-39 | `components/duo/DuoSettingsSheet.tsx:73` | Copy: "answers and presence are simulated" | UI DEMO | — | Remove with M-22 | 13 |
| M-40 | `components/duo/rooms/music/MusicRoom.tsx:246`; `components/duo/rooms/movie/Screening.tsx:253` | "Demo track" / "a demo screening" labels | UI DEMO | Honest labels | Follow the provider decision | 16 |
| M-41 | `pages/Privacy.tsx:8-94`; `pages/Help.tsx:20-33,70` | Prototype-accurate privacy and help text ("there isn't one yet", "the prototype takes no payment") | LEGITIMATE STATIC CONTENT (prototype-accurate) | Becomes false at launch | Rewrite (legal review) | 22 |
| M-42 | `landing/sections/Hero.tsx:133`; `landing/sections/Safety.tsx:11-17`; `components/signup/GoogleResultStep.tsx:98` | "Verified campus community", "College verified", "Human verified", "College verified ✓" | **PRODUCTION RISK** | Public claims that are currently bypassable (VERIFIED) | Keep claims only once G-03–G-05 are closed | 5–7 |
| M-43 | `landing/data.ts:1-8,99-181`; `landing/sections/CampusStory.tsx:10` | Landing demo built from bundled fictional people and media | UI DEMO | Illustrative; uses stock faces (M-15) | Owned, consented imagery | 23 |
| M-44 | `data/duoActivities.ts` (752 lines) | Questions, bingo squares, hangout steps | LEGITIMATE STATIC CONTENT | Product content | Shared content package (server needs ids) | 15 |
| M-45 | `config/onboarding.ts`, `config/discovery.ts`, `config/signup.ts`, `config/activities.ts`, `config/rooms.ts` | Options, limits, copy | LEGITIMATE STATIC CONTENT | Must be **mirrored** server-side for validation | Shared constants package | 1, 9 |
| M-46 | `config/campus.ts:4-31` | Single college hard-coded (see §6) | LEGITIMATE STATIC CONTENT (single-campus) | Tenancy is implicit | `College` / `CollegeDomain` data | 2, 6 |
| M-47 | `pages/Splash.tsx`; `app/AppScreens.tsx:36-41` | Route declared first; never renders | DEAD CODE | — | Delete | 23 |
| M-48 | `services/auth/LocalAuthService.ts:22` | Legacy `password` field in stored accounts is ignored | STALE CODE | — | Delete with M-08 | 5 |
| M-49 | `state/persistence.ts:2-3,135-139` | Legacy `likesRemaining` migration | STALE CODE | — | Delete once no prototype data matters | 23 |
| M-50 | `lib/intent.ts`; `lib/parse.ts:107-112` | Legacy intent labels → ids; legacy city placeholder repair | STALE CODE | — | Delete after launch (one-off import at most) | 23 |
| M-51 | `data/demoPhotos.ts:47-61` `FALLBACK_PHOTO`; `hooks/useImageFallback.ts:2` | Inline SVG placeholder for failed images | LEGITIMATE STATIC CONTENT | Local, no third party | Keep | — |
| M-52 | `data/demoPhotos.ts:44` `PREVIEW_PLACEHOLDER_PHOTO`; `components/onboarding/ProfilePreview.tsx:4` | Remote picsum image as the preview placeholder | UI DEMO | Third-party request | Use a local placeholder | 8 |
| M-53 | `lib/onboarding.ts` `buildUserProfile` | Hard-codes `completeness: 100`, `preferences: ["everyone"]` | PROTOTYPE LOGIC | Server should compute | Server computes | 9 |
| M-54 | `state/AppProvider.tsx` (`logOut`) + `types/user.ts` `AccountSummary.progress: unknown` | Log out copies the entire app state into the local account; log in restores it via `parseAppState` | PROTOTYPE LOGIC | Snapshot restore is not a data model | Server is the system of record | 5 |
| M-55 | `state/persistence.ts:177-179`; `state/AppProvider.tsx` | **All** domain state (likes, passes, blocks, Duos, messages, moments, quota, plan) has localStorage as its only system of record | **PRODUCTION RISK** | Data loss per device; tampering; no multi-device | API + DB | 1–16 |
| M-56 | `state/persistence.ts` (`currentUser`), `state/onboardingDraft.ts:88-89`, `services/auth/LocalAuthService.ts:76-82` | DOB, email and **red flags** at rest in plaintext in 3 localStorage keys (probe VERIFIED for the state key) | **PRODUCTION RISK** | Sensitive data readable by any script on the origin and anyone with device access | Server storage; minimal client cache | 9 |

**Totals:**

| Class | IDs | Count |
|---|---|---:|
| PRODUCTION RISK | M-01, 04–22, 25, 30, 31, 42, 55, 56 | **26** |
| PROTOTYPE LOGIC | M-23, 24, 26, 27, 33, 34, 35, 36, 53, 54 | 10 |
| UI DEMO | M-02, 03, 28, 29, 32, 37, 38, 39, 40, 43, 52 | 11 |
| LEGITIMATE STATIC CONTENT | M-41, 44, 45, 46, 51 | 5 |
| STALE CODE | M-48, 49, 50 | 3 |
| DEAD CODE | M-47 | 1 |
| LEGITIMATE TEST DATA | none (the repo has no tests) | 0 |
| UNKNOWN | none | 0 |

## 3. Reviewed occurrences that are not mocks

| Occurrence | Why it is not a mock |
|---|---|
| `MusicRoom.tsx:74`, `MovieRoom.tsx:269` `Date.now() + Math.random()` | React keys for floating reaction bubbles (UI-only, ephemeral) |
| `setInterval` in `OtpStep.tsx:76` (countdown), `MusicRoom.tsx:101,117`, `MovieRoom.tsx:303,330` (position save and clock), `Confessions.tsx:47` (relative-time clock), `SynthPlayer.ts:275` (audio tick) | UI timers; they keep working with a real backend (the position save becomes a throttled sync) |
| `Onboarding.tsx:196` chapter-transition timer; `useTimeouts` users | UI pacing |
| Input `placeholder` attributes | UI copy |
| "Fake profile or spam" (`SafetyFlows.tsx:7`) | A report reason offered to users |
| `stableHash` card variants, confession tones | Deterministic UI choices |

## 4. localStorage dependency inventory (VERIFIED, `services/storage.ts`)

| Key | Written by | Contents | Sensitive? | TARGET |
|---|---|---|---|---|
| `campus_crush_state_v1` | `state/persistence.ts` `saveAppState` | onboarding flag, `currentUser` (incl. email, birthday, **red flags**), settings, `activeAccountEmail`, `signupDraft`, plan, full `social` (likes, passes, blocks, quota, Duos with messages and moments) | **Yes** | Replace with API data; keep at most non-sensitive UI prefs |
| `campus_crush_accounts_v1` | `LocalAuthService` | Array of accounts: name, email, photo ref, full profile, **whole-state `progress` snapshot**, joined | **Yes** | Delete (server users) |
| `campus_crush_onboarding_draft_v1` | `state/onboardingDraft.ts` | Phase, step index, all answers incl. red flags | **Yes** | Keep client-side only while onboarding; clear on submit (already done) |
| `campus_crush_photos_v1` | `LocalPhotoStore` | Map id → JPEG data URL | Yes (faces) | Delete (S3) |
| `campus_crush_confessions_v1` | `LocalConfessionService` | seededAt, own posts, loved ids, hidden ids | Low | Delete (server) |

## 5. Hardcoded data audit (brief §30)

| Value | Where | Recommended home | Why |
|---|---|---|---|
| College domain `mitsgwl.ac.in` | `config/campus.ts:28` | **DATABASE DATA** (`CollegeDomain`) | Needed server-side for verification; one row per domain; multi-campus later |
| College name, city, nearby cities, college list | `config/campus.ts:4-24` | **DATABASE DATA** (`College`) + CLIENT CONSTANTS for copy until multi-campus | Tenancy |
| Plan prices ₹0 / ₹29 / ₹99 | `config/plans.ts` | **SERVER CONSTANTS or DB** (`Plan`) + Razorpay plan ids; client reads PY1 | Prices must be authoritative where charging happens |
| Like quotas 7 / 25 / 100 and periods | `config/plans.ts`, `lib/likeQuota.ts` | **SERVER CONSTANTS** (with `Plan`) | Enforcement is server-side |
| OTP length 6, resend cooldown 24 s, lifetime 120 s | `config/signup.ts`, `MockOtpService.ts` | **CONFIGURATION** (provider settings) | Cognito controls code format and lifetime (UNKNOWN exact values; confirm in Cognito settings) |
| User ids / profile ids | `data/profiles.ts` (e.g. string ids) | **DATABASE DATA** (UUID) | — |
| Match / Duo ids `duo-${profileId}` | `state/duo/model.ts` `duoIdFor` | **DATABASE DATA** (UUID); never derived from another user's id | Deterministic ids leak identity and collide across viewers |
| Messages / replies | `data/partnerScripts.ts` | Delete (real users write messages) | — |
| Usernames (bundled + `CONFESSION_AUTHORS`) and reserved words | `data/profiles.ts`, `data/confessions.ts`, `LocalUsernameService.ts` | Reserved list → **SERVER CONSTANTS**; handles → DATABASE DATA | — |
| Music tracks | `data/music.ts` | Provider catalogue or licensed content table (**decision**) | See [09](09_EXTERNAL_INTEGRATION_MATRIX.md) |
| Movies | `data/movies.ts` | Metadata provider (TMDB needs a commercial agreement) or curated table | same |
| Interests, vibes, rhythms, hangouts, intents, red flags, identities, prompts | `config/onboarding.ts` | **CLIENT CONSTANTS + SERVER CONSTANTS** (versioned shared package); custom answers → DATABASE DATA | Genuinely static option lists; the DB stores stable ids |
| Filter groups | `config/discovery.ts` | CLIENT + SERVER CONSTANTS | — |
| Activity content (questions, bingo, hangout) | `data/duoActivities.ts` | SERVER CONSTANTS (shared package), DB only if editors must change it without deploys | — |
| Room / activity metadata | `config/rooms.ts`, `config/activities.ts` | CLIENT CONSTANTS | UI only |
| Invitation TTL 24 h | `state/duo/rooms.ts` | SERVER CONSTANTS | Enforced by the expiry job |
| Confession limits and patterns | `lib/confessions.ts` | CLIENT + SERVER CONSTANTS | — |
| Feature switches (Confessions on/off, Music/Movie rooms, payments live) | none exist | **FEATURE FLAGS** (TARGET) | Lets risky surfaces ship dark |

## 6. Every place the single-campus (`mitsgwl.ac.in` / MITS Gwalior) assumption exists (brief §7)

| File : line | Assumption |
|---|---|
| `src/config/campus.ts:4,7,10,19-24,28,31` | Source of truth: `COLLEGE_NAME`, `CAMPUS_CITY`, `NEARBY_CITIES`, `COLLEGES`, `COLLEGE_EMAIL_DOMAIN`, `CAMPUS_LABEL` |
| `src/services/index.ts:4,39` | Verification service built with the single domain |
| `src/data/googleDemoAccounts.ts:8-9` | Demo accounts on the domain (one looks like a real person's address) |
| `src/data/profiles.ts:6,55-56` | Every bundled student is at MITS Gwalior |
| `src/lib/onboarding.ts:2,36,43,190,227` | Default college and city |
| `src/lib/parse.ts:5,112` | City repair uses the campus city |
| `src/lib/place.ts:1,9` | "City shown only when it isn't the campus's own" |
| `src/components/onboarding/StudyStep.tsx:5,63` | "Verified" badge when college equals `COLLEGE_NAME` |
| `src/components/onboarding/BasedStep.tsx:4,29` | City hint and nearby cities |
| `src/components/discovery/DiscoverHeader.tsx:3,20`; `src/landing/screens/DiscoverScreen.tsx:4,20` | Header copy |
| `src/pages/Confessions.tsx:11,66`; `src/components/duo/rooms/CampusRoom.tsx:5,38` | Copy |
| `src/pages/Help.tsx:4,20-21` | FAQ copy with the domain |
| `src/pages/Welcome.tsx:7,112` | Copy |
| `src/landing/sections/Hero.tsx:5,89`; `LandingFooter.tsx:4,21`; `CampusStory.tsx:9,105` | "Made for MITS Gwalior" |
| `frontend/README.md:36`; `frontend/ARCHITECTURE.md:160,248-250` | Docs |

**What must become configurable (TARGET):**
- **Tenant data:** the college record and its domain allow-list move to the database.
- **Session context:** the user's college comes from their verified membership, not from a constant.
- **Copy:** UI copy reads the college name from the session context or `/v1/colleges`.
- **Locality:** city and nearby-city hints come from the college record.

## 7. PRODUCTION MOCK ELIMINATION CHECKLIST (brief §52)

Every production-runtime mock or local implementation found in the repository. None are eliminated in Phase 0. Phase numbers refer to [20](20_PRODUCTION_BACKEND_ROADMAP.md).

| ☐ | Mock / local implementation | Replace with | Removal proof (DoD) | Phase |
|---|---|---|---|---|
| ☐ | `MockOtpService` (+ `demoCode`, banner, Help copy) | Backend `auth` → Cognito EMAIL_OTP (SES production) | No `demoCode` in the interface; E2E sends a real email in staging | 5 |
| ☐ | `MockGoogleAuthService` + `GoogleOAuthPopup` + `googleDemoAccounts` | Google sign-in (Cognito federation or GIS) + server ID-token checks (`aud`, `iss`, `exp`, `email_verified`, `hd`) | Files deleted; API rejects a non-allowed `hd` | 6 |
| ☐ | `DomainCollegeVerificationService` (client) | Server `verification` + `CollegeDomain` table | Client keeps only a UX hint; server is authoritative | 6 |
| ☐ | `MockLivenessService` | Rekognition Face Liveness (backend session + Amplify `FaceLivenessDetector`) | Verification row with provider session id and confidence | 7 |
| ☐ | `LocalAuthService` (accounts + snapshot restore) | `/v1/auth/*`, `/v1/me` | localStorage has no accounts key | 5 |
| ☐ | Router-state verification hand-off (`verifiedEmail`) | Server session | Code path removed | 5 |
| ☐ | `RequireOnboarding` flag guard | Session + `onboardingState` from `/v1/me` | Guard reads the server session | 4–5 |
| ☐ | `LocalProfileRepository` + `data/profiles.ts` + `likesUser` + static `verified` | `/v1/discovery/feed`, `/v1/profiles/{id}` | Bundled profiles absent from production bundle | 9–10 |
| ☐ | `LocalPhotoStore` + demo-photo pools + "Add a demo photo" | S3 presigned uploads + CloudFront | No data URLs in storage; no pravatar/picsum requests in production | 8 |
| ☐ | `LocalUsernameService` | `/v1/usernames/*` + unique index | Taken-check hits the API | 9 |
| ☐ | `LocalConfessionService` + seed wall | `/v1/confessions` + moderation | No seed data in production | 18 |
| ☐ | Local-only reports (`SafetyFlows`, confession report) | `/v1/reports` → moderation queue | A report creates a case visible in admin | 12 |
| ☐ | Local block / unmatch | `/v1/blocks`, `/v1/matches/{id}/unmatch` enforced in every query | Contract tests for both directions | 12 |
| ☐ | `MockDuoPartnerService` + `partnerScripts` + scheduler + simulation fields + `clock` | Real second user over realtime | Files deleted; Duo type has no simulation fields | 13–16 |
| ☐ | `LocalDuoSync` | Socket.IO client implementing `DuoSync` | Events cross two browsers in staging | 13 |
| ☐ | Client-held partner answers | Sealed answers + reveal endpoint | Responses never include the other's answer before reveal | 15 |
| ☐ | `MockMusicService` / `SynthPlayer` / `data/music.ts` | Provider architecture after the licensing decision (or keep as clearly labelled demo content with the product owner's sign-off) | Decision recorded | 16 |
| ☐ | `MockMovieService` / `DemoScreeningPlayer` / `data/movies.ts` | Metadata provider under an agreement (or curated catalogue); playback rights decided separately | Decision recorded | 16 |
| ☐ | Free `choosePlan` + client quota | `/v1/plans`, `/v1/me/entitlements`, Razorpay, `QuotaPeriod` | Probe 3 fails (edits do nothing) | 11, 20 |
| ☐ | `useSimulatedLoad`, `simulateLatency` | Real request status | Files deleted | 4 |
| ☐ | `lib/ids.ts` client ids for server records | Server ids + idempotency keys | — | 13 |
| ☐ | Placebo settings (incognito, read receipts, notifications, theme) | Implemented behaviour, or hidden | Each toggle has an effect test | 19 |
| ☐ | Developer tools and "Prototype" copy (Settings, error fallback, Duo settings) | Removed or gated | Not in production build | 23 |
| ☐ | localStorage as system of record (`campus_crush_state_v1`) | API + short-lived cache | Only UI prefs remain locally | 1–16 |
