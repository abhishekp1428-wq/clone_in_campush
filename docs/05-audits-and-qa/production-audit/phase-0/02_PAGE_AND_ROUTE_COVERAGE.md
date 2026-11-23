# 02 · Page and Route Coverage

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **CURRENT** is the repo as it is today. **TARGET** is a proposal and is not implemented. API ids (A1, PR3, …) are defined in [07_API_COVERAGE_MATRIX.md](07_API_COVERAGE_MATRIX.md). DB entities are defined in [06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md).

## 1. Route table (CURRENT, VERIFIED from `src/app/AppScreens.tsx`, `src/app/App.tsx`, `src/app/routes.ts`)

**22 route patterns.** `/` resolves to three different things depending on local state. The rooms and activities are URL parameters, and three screens use a `?view=` overlay parameter.

| # | Pattern | Element | Guard (CURRENT) | Notes |
|---|---|---|---|---|
| 1 | `/` | `Surface` → **Landing** (if `!onboardingComplete`) / index → **Discover** (if onboarded) / `Splash` (declared, never renders) | none / `RequireOnboarding` | Splash is dead code (`AppScreens.tsx:36-41`) |
| 2 | `/welcome` | `Welcome` | none | Redirect target of the guard |
| 3 | `/login` | `LoginScreen` | none | |
| 4 | `/signup` | `SignUpScreen` | none | |
| 5 | `/onboarding` | `Onboarding` | **none** | Reachable without verification (VERIFIED probe) |
| 6 | `/help` | `Help` | none | |
| 7 | `/privacy` | `Privacy` | none | |
| 8 | `/guidelines` | `Guidelines` | none | |
| 9 | `/discover` | `Discover` | `RequireOnboarding` + `AppShell` | |
| 10 | `/matches` | `Matches` | same | `?view=<profileId>` overlay |
| 11 | `/confessions` | `Confessions` | same | |
| 12 | `/profile` | `Profile` | same | |
| 13 | `/edit-profile` | `EditProfile` | same | |
| 14 | `/settings` | `Settings` | same | |
| 15 | `/preferences` | `Preferences` | same | |
| 16 | `/plan` | `PlanPage` | same | |
| 17 | `/duo/:duoId` | `DuoLayout` → `DuoHome` | `RequireOnboarding` | `?view=` overlay; only `status === "active"` Duos open (`DuoLayout.tsx:52-54`) |
| 18 | `/duo/:duoId/chat` | `DuoChat` | same | |
| 19 | `/duo/:duoId/moments` | `DuoMoments` | same | |
| 20 | `/duo/:duoId/room/:room` | `DuoRoom` → Music / Movie / Games / Questions / Hangout / Campus (`moments` redirects to #19) | same | invalid room → "Couldn't open this room." |
| 21 | `/duo/:duoId/play/:activity` | `DuoActivity` → 10 kinds on 9 screens | same | invalid kind → "Couldn't open this activity." |
| 22 | `*` | `NotFound` | none | |

Discover also uses `?view=<profileId>` (`Discover.tsx:59`). Its overlay closes with `navigate(-1)` (`useOverlayParam.ts:35`).

## 2. Page coverage, part A: access and entry

"TARGET" columns say what production must require. **Bold** marks a current gap.

| ID | Route / Screen | Component | Entry condition (CURRENT) | Auth required? CURRENT → TARGET | College verification? CURRENT → TARGET | Human verification? CURRENT → TARGET | Onboarding required? CURRENT → TARGET |
|---|---|---|---|---|---|---|---|
| P-01 | `/` (signed-out) Landing | `landing/LandingPage.tsx` (lazy) | `pathname === "/" && !onboardingComplete` (`App.tsx:25`) | No → No | No → No | No → No | Shown only if not onboarded → shown to visitors **without a valid session** |
| P-02 | `/` Splash | `pages/Splash.tsx` | Never matched | n/a | n/a | n/a | DEAD CODE |
| P-03 | `/welcome` | `pages/Welcome.tsx` | Anyone | No → No | No → No | No → No | No → No |
| P-04 | `/signup` | `pages/auth/SignUpScreen.tsx` + `components/signup/*` | Anyone; `location.state.verifiedEmail` jumps to the "verified" step (`SignUpScreen.tsx:46-64`) | Creates the account → must create a **server session** | **Client suffix check only** → server allow-list + Google `hd` | **Mock, always passes** → Rekognition result verified server-side | No → No |
| P-05 | `/login` | `pages/auth/LoginScreen.tsx` | Anyone | Restores an account from localStorage → server session | Client suffix check → server | No → No (already verified at sign-up) | No → No |
| P-06 | `/onboarding` | `pages/Onboarding.tsx` + `components/onboarding/*` | **Anyone, directly** (probe: fresh device lands on "1/16") | **No** → Yes | **No** → Yes | **No** → Yes | n/a |
| P-07 | `/`, `/discover` | `pages/Discover.tsx` | `onboardingComplete` flag | **Flag only** → Yes | Implicit → Yes | Implicit → Yes | Flag → server `onboardingCompletedAt` |
| P-08 | `/matches` | `pages/Matches.tsx` | same | same | same | same | same |
| P-09 | `/confessions` | `pages/Confessions.tsx` | same | same | same | same | same (+ username required to post, `Confessions.tsx:72`) |
| P-10 | `/profile` | `pages/Profile.tsx` | same | same | same | same | same |
| P-11 | `/edit-profile` | `pages/EditProfile.tsx` | same | same | same | same | same |
| P-12 | `/settings` | `pages/Settings.tsx` | same | same | same | same | same |
| P-13 | `/preferences` | `pages/Preferences.tsx` | same | same | same | same | same |
| P-14 | `/plan` | `pages/Plan.tsx` | same | same | same | same | same |
| P-15 | `/help` | `pages/Help.tsx` | Anyone | No → No | No → No | No → No | No → No |
| P-16 | `/privacy` | `pages/Privacy.tsx` | Anyone | No → No | No → No | No → No | No → No |
| P-17 | `/guidelines` | `pages/Guidelines.tsx` | Anyone | No → No | No → No | No → No | No → No |
| P-18 | `/duo/:duoId` | `pages/duo/DuoLayout.tsx` + `DuoHome.tsx` | Flag + a local active Duo with that id | Flag → Yes **+ Duo membership (authorization)** | → Yes | → Yes | → Yes |
| P-19 | `/duo/:duoId/chat` | `pages/duo/DuoChat.tsx` | same | same | same | same | same |
| P-20 | `/duo/:duoId/moments` | `pages/duo/DuoMoments.tsx` | same | same | same | same | same |
| P-21 | `/duo/:duoId/room/:room` | `pages/duo/DuoRoom.tsx` → `MusicRoom`, `MovieRoom`, `GamesRoom`, `OurQuestions`, `FirstHangout`, `CampusRoom` | same + valid room id | same | same | same | same |
| P-22 | `/duo/:duoId/play/:activity` | `pages/duo/DuoActivity.tsx` → `ChoiceGame` (×2 kinds), `TwoTruths`, `GuessMe`, `WrittenAnswer` (×2), `FirstHangout`, `CampusBingo`, `SongSwap`, `MovieRoom` (movie_pick) | same + valid kind | same | same | same | same |
| P-23 | `*` | `pages/NotFound.tsx` | Unknown path | No → No | No → No | No → No | No → No |

## 3. Page coverage, part B: data and dependencies

| ID | Primary purpose | Data source (CURRENT) | Service used | State source | API currently used? | Mock/local data? | Database dependency (TARGET) | Realtime dependency (TARGET) | External provider (TARGET) |
|---|---|---|---|---|---|---|---|---|---|
| P-01 | Explain the product; CTAs to `/signup`, `/login` | `landing/data.ts` built from bundled `PROFILES`, `MOVIES`, `MUSIC_TRACKS`; stock photos | none (imports data directly) | component state | **No** | Yes: fictional people and remote stock photos | none | none | CDN for owned assets |
| P-02 | — | — | — | — | No | — | — | — | — |
| P-03 | Choose sign up or log in; campus photo fan | `profileRepository` (bundled faces) | ProfileRepository | — | No | Yes | none (static marketing art) | none | CDN |
| P-04 | Prove college email (OTP) or Google; human check | `otpService`, `googleAuthService`, `collegeVerificationService`, `livenessService`; `beginVerifiedSignup`, `logInWithVerifiedEmail` | Otp, Google, College, Liveness, Auth | component + AppProvider | No | **Yes, all mocked** | User, AuthIdentity, College, CollegeDomain, Verification, Consent | none | Cognito, SES, Google, Rekognition |
| P-05 | Passwordless login; restore the account | `otpService`, `authService.findAccount` | Otp, Auth | component + AppProvider | No | Yes | User, AuthIdentity | none | Cognito, SES |
| P-06 | 16-step profile → celebration → plan pick | draft (localStorage), `usernameService`, `photoStore`, `config/onboarding.ts` | Username, PhotoStore | component + AppProvider (`completeOnboarding`, `choosePlan`) | No | Yes (local persistence, demo photos) | Profile, ProfilePrompt, ProfileSelection, PrivateRedFlag, ProfilePhoto, MediaAsset, Entitlement | none | S3/CloudFront; optional image moderation |
| P-07 | **The only people-discovery surface**: queue, like, pass, undo, detail, Match Moment | `profileRepository.list()` (14 bundled) + AppProvider (`likedIds`, `passedIds`, `blockedIds`, `duos`, `likeQuota`, `preferences`) | ProfileRepository | AppProvider (localStorage) | No | **Yes** | Profile (public view), Like, Pass, Block, QuotaPeriod, Entitlement, Duo | `match:new` to the *other* user; optional feed invalidation | CDN |
| P-08 | People who like you; new matches, active Duos, conversations, past | `profileRepository` + `likesUser` + AppProvider `duos` | ProfileRepository | AppProvider | No | Yes | Like, Duo, DuoMember, DuoMessage (last), Block | Yes (badges, new match, new message) | — |
| P-09 | Campus confessions wall | `confessionService` (seed wall + device posts) | ConfessionService | `useConfessions` component state | No | Yes | Confession, ConfessionLove, Report | Optional (live wall, P2) | — |
| P-10 | Own profile summary, plan, links | `currentUser`, `plan`, `likeQuota` | — | AppProvider | No | Local | Profile, Entitlement, QuotaPeriod | none | CDN |
| P-11 | Edit profile, photos | `updateCurrentUser`, `photoStore`, `PROFILE_PHOTO_CHOICES` | PhotoStore | AppProvider | No | Local + stock photos | Profile, ProfilePrompt, ProfileSelection, ProfilePhoto, MediaAsset | none | S3/CloudFront |
| P-12 | Settings, blocked list, log out, resets | `settings`, `blockedIds`, `accountEmail`, `logOut`, `resetDemo` | Auth (via AppProvider) | AppProvider | No | Local; **placebo toggles** | UserSettings, Block, AuthIdentity | `session:revoked` (optional) | Cognito (sign-out / revoke) |
| P-13 | "Show me" + filters | `preferences` | — | AppProvider | No | Local | DiscoveryPreference | none | — |
| P-14 | Plans, likes left, switch plan | `config/plans.ts`, `plan`, `likeQuota`, `choosePlan` | — | AppProvider | No | **Local; free switching** | Plan, Subscription, Payment, Entitlement, QuotaPeriod, WebhookEvent | `entitlement:updated` | Razorpay |
| P-15 | FAQs | static + `otpService.demoCode` | Otp (demo code only) | — | No | Static (prototype copy) | none | none | — |
| P-16 | Privacy notice | static | — | — | No | Static (prototype copy) | Consent (notice version) | none | — |
| P-17 | Community guidelines | static | — | — | No | Static | none | none | — |
| P-18 | Duo home: presence, experiences, invitations, conversation preview, moments wall, settings sheet | AppProvider `duos`, `profileRepository.getById`, `duoPartnerService.pace` | DuoPartner, DuoSync | AppProvider | No | **Yes (the partner is simulated)** | Duo, DuoMember, DuoInvitation, SharedMoment, DuoMessage | **Yes** (presence, invitations, moments) | — |
| P-19 | Conversation | `duos[].messages`; `sendMessage`, `retryMessage`, `reactToMessage`, `setStarter` | DuoPartner (simulated replies) | AppProvider | No | Yes | DuoMessage, MessageReaction, DuoMember (read) | **Yes** (message, typing, read, reaction) | — |
| P-20 | Shared moments | `duos[].moments` | — | AppProvider | No | Yes | SharedMoment | Yes (`moment:created`) | — |
| P-21 | Rooms | room actions; `musicService`/`movieService` players; `duoPartnerService` | Music, Movie, DuoPartner, DuoSync | AppProvider + players | No | Yes (demo media, simulated partner) | DuoMediaState, MusicQueueItem, TrackReaction, ActivityRun, DuoInvitation | **Yes** (presence, play/pause/seek follow, reactions, queue) | Music/movie provider (decision pending, see [09](09_EXTERNAL_INTEGRATION_MATRIX.md)) |
| P-22 | Activities (10 kinds) | activity actions; `data/duoActivities.ts`; partner answers from `duoPartnerService` | DuoPartner | AppProvider | No | Yes (**partner answers live in the client**) | ActivityRun, ActivityAnswer, SharedMoment | **Yes** (answer locked, reveal) | — |
| P-23 | 404 | none | — | — | No | No | none | none | — |

## 4. Page coverage, part C: states, platforms, tests, status

State columns list what exists **today** (VERIFIED by reading the screens). "Tests" means tests **in the repo**: there are none. The scratchpad Playwright suites used during development live outside the repo and are not a test suite (see [15](15_TESTING_AND_QA_AUDIT.md)).

| ID | Loading state | Empty state | Error state | Retry behaviour | Mobile | Desktop (if relevant) | Tests | Status | Production readiness |
|---|---|---|---|---|---|---|---|---|---|
| P-01 | Suspense fallback (blank page background); sections render after first paint (`useAfterFirstPaint`) and sit in `Later` | n/a | none (images fall back to `Face`) | n/a | Responsive, phones first | Full-width website (the only place `sm:`/`md:`/`lg:` are used) | none | UI COMPLETE; content partly MOCKED | **NOT READY**: claims and demo data (see §7) |
| P-02 | — | — | — | — | — | — | none | DEAD | Remove (TARGET) |
| P-03 | none (sync data) | n/a | none | n/a | Grid rows, 360–430 px | 375×667 phone card | none | UI COMPLETE | NOT READY (bundled faces) |
| P-04 | "Sending…", Google "connecting / verifying", camera "requesting" | n/a | Wrong domain; wrong code; expired code; Google error (`GoogleResultStep.tsx:138`); wrong Google account; camera denied (`CameraDenied.tsx`); liveness "We didn't catch that." | Resend after 24 s cooldown; Google "Try again"; camera "Try again" | yes | phone card | none | UI COMPLETE; logic MOCKED | **NOT READY (P0)** |
| P-05 | Account lookup (500 ms simulated) | `noAccount` step ("We couldn't find…", `LoginScreen.tsx:171`) | Wrong or expired code (OtpStep) | Resend; "Join with this email" | yes | phone card | none | UI COMPLETE; logic MOCKED/LOCAL | **NOT READY (P0)** |
| P-06 | Username check indicator | n/a | Per-step validation; photo errors "unreadable / too large / no room left on this device" (`PhotoGrid.tsx:24-26`); limit hints | Inline correction | yes (6 phone sizes checked in scratchpad) | phone card | none | UI COMPLETE; persistence LOCAL | **NOT READY (P0)** |
| P-07 | `useSimulatedLoad` fake skeleton (`Discover.tsx:70`) | `DeckEmptyState` exhausted / filtered / none (`DeckEmptyState.tsx:4-23`); `LikesSheet` when out of likes | ProfileDetail "Couldn't load this profile." only; **no fetch error, no offline** | none | Never scrolls; card fills the height | phone card | none | UI COMPLETE; data MOCKED | **NOT READY (P0)** |
| P-08 | `MatchesSkeleton` (simulated, `Matches.tsx:62,136`) | "No matches yet." (`Matches.tsx:139-141`) | none | none | yes | phone card | none | UI COMPLETE; data MOCKED | **NOT READY (P0)** |
| P-09 | Skeleton list (`Confessions.tsx:120`) during 320 ms simulated latency | "It's quiet in here." / "Nothing from you yet." (`Confessions.tsx:127-129`) | **none**: `useConfessions` has no rejection handling; optimistic love/remove/report without rollback | none | yes | phone card | none | UI COMPLETE; data LOCAL | **NOT READY (P0)** |
| P-10 | none | n/a | none | n/a | yes | phone card | none | LOCAL | NOT READY |
| P-11 | none | n/a | Photo prep errors | Inline | yes | phone card | none | LOCAL | NOT READY |
| P-12 | none | Blocked list sheet | none | n/a | yes | phone card | none | **Placebo toggles** | NOT READY |
| P-13 | none | n/a | none | n/a | yes | phone card | none | LOCAL | NOT READY |
| P-14 | none | n/a | none | n/a | yes | phone card | none | No payment | **NOT READY (P0 entitlement spoof)** |
| P-15 | n/a | n/a | n/a | n/a | yes | phone card | none | Prototype copy (demo code) | NOT READY (copy) |
| P-16 | n/a | n/a | n/a | n/a | yes | phone card | none | Prototype copy ("there isn't one yet", `Privacy.tsx:22`) | NOT READY (legal) |
| P-17 | n/a | n/a | n/a | n/a | yes | phone card | none | COMPLETE (static) | READY after legal review; its promises depend on server enforcement |
| P-18 | `DuoSkeleton` (simulated; skipped when arriving from a match, `DuoHome.tsx:79`) | "No shared moments yet." (`MomentsWall.tsx:34`) | "Couldn't find this Duo." for missing or ended Duos (`DuoLayout.tsx:103`) | Back to Matches | yes | phone card | none | UI COMPLETE; partner MOCKED | **NOT READY (P0)** |
| P-19 | none | Openers from shared context (`DuoChat.tsx:30`) | Per-message "Couldn't send. Tap to retry" **only when `navigator.onLine` is false** (`DuoChat.tsx:371-377`, `AppProvider.tsx:96`) | Tap to retry | yes | phone card | none | Partner MOCKED | **NOT READY (P0)** |
| P-20 | none | "Nothing kept yet." (`DuoMoments.tsx:50`) | none | n/a | yes | phone card | none | LOCAL | NOT READY |
| P-21 | `RoomLoading` while the lazy chunk loads | "The queue is empty right now." (`MusicRoom.tsx:195`) | "Couldn't open this room." (invalid id) | "Back to your Duo" | yes | phone card | none | Demo media; partner MOCKED | **NOT READY** |
| P-22 | `RoomLoading` | "Nothing left to guess right now." (`GuessMe.tsx:61`) | "Couldn't open this activity." (invalid kind) | Back | yes | phone card | none | Partner MOCKED; answers in client | **NOT READY** |
| P-23 | n/a | n/a | is the error page | Home / back (`NotFound.tsx:41,50`) | yes | phone card | none | COMPLETE | READY |

**Cross-cutting (VERIFIED):** a single `ErrorBoundary` (`AppScreens.tsx:118-123`) catches render crashes and offers "Try again" or "Clear demo data". **No screen has** an unauthorized, forbidden, timeout, reconnect or partial-failure state, because nothing talks to a server.

## 5. Overlays, sheets, dialogs and sub-flows (reachable screens that are not routes)

| Surface | Opened from | Component | Data / action (CURRENT) | TARGET API | Status |
|---|---|---|---|---|---|
| Profile detail (`?view=`) | Discover, Matches, Duo home | `discovery/ProfileDetail.tsx` | `profileRepository.getById` | PR6 | MOCKED data |
| Match Moment | Discover like / Matches like-back | `discovery/MatchMoment.tsx` | outcome of `likeProfile` | L1 response | MOCKED match logic |
| Discover intro | first Discover visit | `discovery/DiscoverIntro.tsx` | `flags.discoverIntroSeen` (local) | U2 (flags) or client-only | LOCAL |
| Likes sheet (out of likes) | Like at zero quota | `discovery/LikesSheet.tsx` | → `/plan` | L3, PY1 | LOCAL |
| Filter sheet / fields | Preferences, empty deck "Adjust filters" | `discovery/FilterSheet.tsx`, `FilterFields.tsx` | `updatePreferences` | D2 | LOCAL |
| Pass toast (undo) | after a pass | `discovery/PassToast.tsx` | `undoPass` | D4 | LOCAL |
| People who like you rail | top of Matches | `discovery/LikesYouRail.tsx` | `peopleWhoLikeYou()` over `likesUser` | L2 | **MOCKED** |
| Safety sheet → report flow / block confirm | profile detail, Duo settings | `safety/SafetySheet.tsx`, `SafetyFlows.tsx` | `hideProfile` / `blockProfile`; the report **stays on device** | R1, B1 | **PRODUCTION RISK** |
| Duo settings | Duo header | `duo/DuoSettingsSheet.tsx` | mute, view profile, report, block, unmatch | DU3, R1, B1, MA2 | LOCAL |
| Experiences sheet | Duo home | `duo/home/ExperiencesSheet.tsx` | room/activity catalogue | client constants | UI |
| Invitations | Duo home | `duo/home/Invitations.tsx` | `sendInvitation`, `respondToInvitation` | DU4, DU5 + socket | MOCKED partner |
| Moment detail | moments wall / timeline | `duo/moments/MomentDetailSheet.tsx` | local moment | MO2 | LOCAL |
| Welcome intro (first Duo) | first Duo open | `duo/home/WelcomeIntro.tsx` | `flags.firstDuoWelcomeSeen` | client-only | LOCAL |
| Queue sheet, music exit sheet | Music room | `rooms/music/QueueSheet.tsx`, `MusicRoom.tsx` | `addToQueue`, `playQueueItem` | DU6 + socket | MOCKED |
| Composer | Confessions | `confessions/ComposerSheet.tsx` | `confessionService.post` | CF2 | LOCAL |
| Confession actions (report / delete) | confession card | `confessions/ConfessionActionsSheet.tsx` | `report` (reason discarded) / `remove` | R1 / CF3 | **PRODUCTION RISK** |
| Edit sections (from preview) | onboarding preview | `onboarding/EditSectionsSheet.tsx` | jump to a step | client-only | UI |
| Celebration → Plan screen | end of onboarding | `onboarding/Celebration.tsx`, `PlanScreen.tsx` | `choosePlan` (no payment) | PY1, PY3 | **PRODUCTION RISK** |
| Google OAuth popup (simulated) | sign-up "Continue with Google" | `signup/GoogleOAuthPopup.tsx` | fictional accounts | A4 via real Google | **PRODUCTION RISK (imitates Google UI)** |
| Blocked sheet | Settings | inside `pages/Settings.tsx` | `unblockProfile` | B2, B3 | LOCAL |
| Toaster | global | `ui/toaster.tsx` | — | — | UI |
| Error fallback | global | `AppScreens.tsx:78-107` | "Clear demo data" | — | UI DEMO |

## 6. Onboarding: all 16 steps traced (CURRENT, VERIFIED from `config/onboarding.ts` `STEPS`, `components/onboarding/QuestionStep.tsx`, `lib/onboarding.ts`, `pages/Onboarding.tsx`)

**The actual order differs from the conceptual list in the Phase 0 brief.** Program and Year are one "College & course" step (which also asks college, semester and graduation year), and there is a "Where are you based?" step.

**Flow wrapper (VERIFIED, `pages/Onboarding.tsx`):**
- Sequence: intro → 16 questions (chapter transitions after configured steps) → **preview "Confirm"** → `completeOnboarding(buildUserProfile(data, age))` (line 210) → Celebration → PlanScreen → `choosePlan` + `clearOnboardingDraft` → Discover (lines 215-219).
- **Resume:** the draft is saved on every change while in intro or questions (lines 103-107), so a refresh resumes at the same step.
- **Back:** the previous step, or the intro from step 1.
- **Preview edits:** return to the preview.
- **Refresh after confirm:** `onboardingComplete` is already true, so the flow re-opens on the plan phase (line 61).
- **Failure paths:** none network-related, because nothing is submitted to a server.

| # | Key | Screen (UI component) | Validation (`isStepComplete`, limits) | State | Persistence (CURRENT) | Service | API (TARGET) | DB (TARGET) | Privacy | Visible to others? |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `name` | Name + @username (`QuestionStep` + `UsernameField`) | name ≥ 2 characters; handle 3–20, shape rules (`lib/username.ts`), must be "available" | local `data`, `stepBlocked` while checking | draft key | `usernameService.check/suggest` (local list) | PR1, PR2; final claim in PR3 (unique) | Profile.name, Profile.username (unique, case-insensitive) | PUBLIC | Yes |
| 2 | `dob` | `DobFields` | Valid date; age 18–100 (`MIN_AGE`/`MAX_AGE`) | local | draft | — | PR3 | Profile.birthDate | **SENSITIVE** (only derived age is public) | Age only |
| 3 | `gender` | Identity options (5 + "describe" ≤ 40 characters) | one option, or custom text | local | draft | — | PR3 | Profile.identity, Profile.identityCustom | PUBLIC-by-choice; handle carefully | Discover exposes only binary `gender` today (gap, see [19](19_GAP_ANALYSIS.md) G-27) |
| 4 | `study` | `StudyStep` (college pre-filled from the verified email domain, program, year, semester, graduation year) | all required | local | draft | — | PR3 | Profile.collegeId (**must come from verified membership**), program, year, semester, graduationYear | PUBLIC | Yes |
| 5 | `based` | `BasedStep` (city pre-filled; campus location optional) | city 2–40 characters | local | draft | — | PR3 | Profile.city, Profile.campusLocation | PUBLIC; **campus location (e.g. hostel) needs a safety review** | Yes, on cards (`ProfileCardFace.tsx:131`) |
| 6 | `intention` | `IntentStep` (8 `IntentId`s or "Say it your way" ≤ 100) | one | local | draft | — | PR3 | Profile.intentId, intentCustom | PUBLIC | Yes (intent chip) |
| 7 | `interests` | multi-select + `AddOwn` | 3–8 | local | draft | — | PR3 | ProfileSelection(category=interest) | PUBLIC | Yes |
| 8 | `vibes` | multi-select + `AddOwn` | 1–3 | local | draft | — | PR3 | ProfileSelection(vibe) | PUBLIC | Yes |
| 9 | `rhythm` | multi-select + `AddOwn` | 1–3 | local | draft | — | PR3 | ProfileSelection(rhythm) | PUBLIC | Yes |
| 10 | `redFlags` | `RedFlagsStep` ("only you see these") | 1–5 (a written one counts), custom ≤ 100 | local | draft | — | PR3 (private section) | **PrivateRedFlag** (separate table) | **PRIVATE** | **Never** |
| 11 | `hangout` | multi-select + `AddOwn` | 1–2 | local | draft | — | PR3 | ProfileSelection(hangout) | PUBLIC | Yes |
| 12 | `prompt1` | `PromptFields` + `WrittenAnswerEditor` | prompt chosen (or custom ≤ 70); answer 3–160 | local | draft | — | PR3 | ProfilePrompt(position 1) | PUBLIC | Yes |
| 13 | `prompt2` | same | same; must differ from prompt 1 | local | draft | — | PR3 | ProfilePrompt(position 2) | PUBLIC | Yes |
| 14 | `photos` | `PhotoGrid` (upload, reorder, remove, "Add a demo photo") | 2–6 | local; image data in `photoStore` | **`campus_crush_photos_v1` (data URLs)** | `photoStore.save/resolve/prune` | M1, M2, M3 | MediaAsset, ProfilePhoto | PUBLIC once approved | Yes |
| 15 | `bio` | textarea | 8–180 characters | local | draft | — | PR3 | Profile.bio | PUBLIC | Yes |
| 16 | `preview` | `ProfilePreview` + `EditSectionsSheet` | — (confirm) | derived preview (**excludes red flags**, `lib/onboarding.ts` `buildProfilePreview`) | draft | — | PR3 (idempotent submit) | all of the above | — | — |

**Red-flag leak check (the brief's special attention list):**

| Could red flags enter… | CURRENT | Evidence | TARGET control |
|---|---|---|---|
| Profile responses / public profile | No other user exists; `DiscoveryProfile` has no red-flag field | `types/profile.ts:16-44` | Separate table; never selected by public queries; DTO allow-lists |
| Discover | Not rendered (probe: red-flag text not on the Discover page) | probe 2 | Contract tests that assert absence |
| Match Moment | Not rendered | VERIFIED by grep: `redFlags`/`customRedFlag` appear only in onboarding components, config, lib, types, state and parsers, never in discovery or Duo components | same |
| API DTOs | No API | — | OpenAPI schemas for public profiles exclude them; response-shape tests |
| **localStorage** | **Yes, plaintext in 3 keys**: `campus_crush_state_v1` (`currentUser`), `campus_crush_onboarding_draft_v1` (draft), `campus_crush_accounts_v1` (account profile + progress snapshot) | probe 2 found `campus_crush_state_v1`; the other two by code (`state/onboardingDraft.ts:88-89`, `LocalAuthService.ts:76-82`) | Server storage; client keeps at most the owner's own copy in memory |
| Analytics | No analytics exist | grep: no analytics SDK | Analytics event schema must exclude them |
| Logs | No logging exists | — | Structured-log redaction list includes red-flag fields |

## 7. Landing page audit (CURRENT, VERIFIED)

| Aspect | Finding |
|---|---|
| Route | `/` for visitors whose local state is not onboarded (`App.tsx:25`). Onboarded users at `/` get Discover. TARGET: decide by **server session**, not the local flag. |
| CTAs | `/signup` and `/login` only (`CtaLink.tsx`, `LandingFooter.tsx:39-44`, `LandingNav.tsx:130`). Footer links go to real pages (Help, Privacy, Guidelines). No dead links. |
| Auth relationship | None. The page never calls a service. |
| Responsive | Phones first; the only surface allowed to use `sm:`/`md:`/`lg:`. |
| Animations | framer-motion; loops pause off screen; `useReducedMotion` respected. |
| External assets | Stock photos from `i.pravatar.cc` and `picsum.photos` (via `landing/data.ts` → `data/demoPhotos.ts`); self-hosted fonts. **No analytics, no trackers, no third-party scripts** (VERIFIED: no script tags besides the app entry). |
| Dependency usage | react-router `Link`, framer-motion, lucide; prefetches the app chunk once idle (`usePreloadApp`), skipped on Save-Data. |
| Static content | Stories built from the real card components and bundled fictional people (Aarushi and viewer "Abhay"). |
| **Claims vs reality** | **"Verified campus community"** (`landing/sections/Hero.tsx:133`), **"College verified"** and **"Human verified"** (`landing/sections/Safety.tsx:11-17`). CURRENT: college verification is a client-side suffix check, human verification always passes, and both can be bypassed by opening `/onboarding` directly (VERIFIED). These claims are **only true once P0 gaps G-03 to G-05 are closed**. "Private preferences … red flags never shown on your profile" is true as rendered but stored in plaintext locally. "Report or block anyone" is true as UI, but reports go nowhere (G-09). |
| Fake social proof | None: no stats, testimonials, logos or AI claims (VERIFIED, matching the AGENTS.md rule). |
| Plans section | Mirrors `config/plans.ts` prices (₹29/week, ₹99/month). CURRENT: no payment exists, so the prices are aspirational until Razorpay ships (G-18). |

## 8. Error / state coverage matrix (brief §42)

Legend: ✅ exists · ◐ partial or simulated · ❌ missing · n/a not applicable. "Unauthorized / Forbidden / Reconnect / Timeout" cannot exist today because there is no server; they are **MISSING** for TARGET.

| Page / feature | Loading | Success | Empty | Error | Retry | Unauthorized | Forbidden | Offline | Reconnect | Partial failure | Timeout |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Landing | ◐ | ✅ | n/a | ❌ | n/a | n/a | n/a | ❌ | n/a | n/a | n/a |
| Welcome | n/a | ✅ | n/a | ❌ | n/a | n/a | n/a | ❌ | n/a | n/a | n/a |
| Sign up: email + OTP | ◐ | ✅ | n/a | ✅ | ✅ (resend, cooldown) | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Sign up: Google | ◐ | ✅ | n/a | ✅ | ✅ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Human check | ◐ | ✅ | n/a | ✅ (denied, failed) | ✅ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Log in | ◐ | ✅ | ✅ (no account) | ✅ (code) | ✅ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Onboarding | n/a | ✅ | n/a | ◐ (validation, photo) | ✅ | ❌ | ❌ | ❌ | n/a | ❌ (submit) | ❌ |
| Discover feed | ◐ (fake) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Like / pass / undo | n/a | ✅ | n/a | ❌ | ❌ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Match Moment | n/a | ✅ | n/a | ❌ | n/a | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Matches | ◐ (fake) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Confessions | ◐ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Profile / Edit | n/a | ✅ | n/a | ◐ (photo) | ◐ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Settings / Preferences | n/a | ✅ | ✅ (blocked) | ❌ | ❌ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Plan / payment | n/a | ✅ | n/a | ❌ | ❌ | ❌ | ❌ | ❌ | n/a | ❌ | ❌ |
| Duo home | ◐ (fake) | ✅ | ✅ | ◐ (not found) | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Duo chat | n/a | ✅ | ✅ | ◐ (offline only) | ✅ | ❌ | ❌ | ◐ | ❌ | ❌ | ❌ |
| Duo rooms | ✅ (chunk) | ✅ | ✅ | ◐ (bad id) | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Duo activities | ✅ (chunk) | ✅ | ✅ | ◐ (bad id) | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Moments | n/a | ✅ | ✅ | ❌ | n/a | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Help / Privacy / Guidelines / 404 | n/a | ✅ | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |

## 9. No-Page-Left-Behind matrix (brief §51)

Each page answers the 16 questions below. A page is marked **INCOMPLETE** if its production path still has open work. Q1 and Q2 were VERIFIED (read and rendered in the scratchpad suites or probes).

Questions:
1. Exists?
2. Renders today?
3. Data used?
4. Mocked?
5. Replacing API
6. Backend module
7. DB entities
8. Needs authentication?
9. Needs authorization?
10. Realtime?
11. Loading state
12. Empty state
13. Error state
14. Retry / reconnect
15. Tests needed
16. What remains

### 9.1 Questions 1–8

| Page | 1 | 2 | 3 Data | 4 Mocked? | 5 API | 6 Module | 7 Entities | 8 Auth |
|---|---|---|---|---|---|---|---|---|
| P-01 Landing | Yes | Yes | bundled demo data, stock photos | Yes (demo content) | none (static) | none | none | No |
| P-02 Splash | Yes | **No** | — | — | none | none | none | — |
| P-03 Welcome | Yes | Yes | bundled faces | Yes | none (static art) | none | none | No |
| P-04 Sign up | Yes | Yes | email, OTP, Google, liveness | Yes | A1–A4, V1–V3, C1, U5 | auth, verification, colleges, users | User, AuthIdentity, College, CollegeDomain, Verification, Consent | No (creates session) |
| P-05 Log in | Yes | Yes | email, OTP, account | Yes | A1–A3, A7, U1 | auth, users | User, AuthIdentity | No (creates session) |
| P-06 Onboarding | Yes | Yes | draft, usernames, photos | Local | PR1–PR3, M1–M3, PY1 | profiles, media | Profile, ProfilePrompt, ProfileSelection, PrivateRedFlag, ProfilePhoto, MediaAsset | **Yes** |
| P-07 Discover | Yes | Yes | profiles, likes, passes, quota | Yes | D1–D4, L1, L3, PR6, R1, B1 | discovery, matching, moderation | Profile, Like, Pass, QuotaPeriod, Entitlement, Duo, Block | Yes |
| P-08 Matches | Yes | Yes | likes received, Duos | Yes | L2, MA1, MA2, L1 | matching, duos, messaging | Like, Duo, DuoMember, DuoMessage | Yes |
| P-09 Confessions | Yes | Yes | wall, loves, reports | Local | CF1–CF4, R1 | confessions, moderation | Confession, ConfessionLove, Report | Yes |
| P-10 Profile | Yes | Yes | own profile, plan, quota | Local | PR5, PY2, L3 | profiles, payments, matching | Profile, Entitlement, QuotaPeriod | Yes |
| P-11 Edit profile | Yes | Yes | own profile, photos | Local | PR4, PR5, M1–M4 | profiles, media | Profile, ProfilePrompt, ProfileSelection, ProfilePhoto, MediaAsset | Yes |
| P-12 Settings | Yes | Yes | settings, blocks, session | Local | U1–U4, B2, B3, A6 | users, moderation, auth | UserSettings, Block, DataRequest | Yes |
| P-13 Preferences | Yes | Yes | preferences | Local | D2 | discovery | DiscoveryPreference | Yes |
| P-14 Plan | Yes | Yes | plans, entitlement, quota | Local | PY1–PY4, PY6, L3 | payments, matching | Plan, Subscription, Payment, Entitlement, QuotaPeriod | Yes |
| P-15 Help | Yes | Yes | static | Prototype copy | none | none | none | No |
| P-16 Privacy | Yes | Yes | static | Prototype copy | none (notice version via U5) | users | Consent | No |
| P-17 Guidelines | Yes | Yes | static | No | none | none | none | No |
| P-18 Duo home | Yes | Yes | Duo, presence, invitations, moments | Yes | DU1–DU5, MO1, socket | duos, realtime | Duo, DuoMember, DuoInvitation, SharedMoment | Yes |
| P-19 Duo chat | Yes | Yes | messages | Yes | MS1–MS4, socket | messaging, realtime | DuoMessage, MessageReaction, DuoMember | Yes |
| P-20 Duo moments | Yes | Yes | moments | Local | MO1, MO2 | activities (moments), duos | SharedMoment | Yes |
| P-21 Duo room | Yes | Yes | room state, media | Yes | DU6–DU11, AC1, socket | duos, activities, realtime | DuoMediaState, MusicQueueItem, TrackReaction, ActivityRun | Yes |
| P-22 Duo activity | Yes | Yes | runs, answers | Yes | AC1–AC5, socket | activities, realtime | ActivityRun, ActivityAnswer, SharedMoment | Yes |
| P-23 404 | Yes | Yes | none | No | none | none | none | No |

### 9.2 Questions 9–16

| Page | 9 Authorization | 10 Realtime | 11 Loading | 12 Empty | 13 Error | 14 Retry/reconnect | 15 Tests needed | 16 Remains → verdict |
|---|---|---|---|---|---|---|---|---|
| P-01 | No | No | ◐ | n/a | ❌ | n/a | E2E smoke, link check, claims check | Owned photography; claims true only after G-03–G-05 → **INCOMPLETE** |
| P-02 | — | — | — | — | — | — | none | Delete → **DEAD (removal planned)** |
| P-03 | No | No | n/a | n/a | ❌ | n/a | E2E smoke | Replace bundled faces with owned art → **INCOMPLETE** |
| P-04 | Rate limits per email/IP | No | ◐ | n/a | ✅ | ✅ | API + E2E: OTP happy/wrong/expired/resend/throttle, domain reject, Google `hd`, liveness pass/fail/retry | Everything server-side → **INCOMPLETE** |
| P-05 | Rate limits | No | ◐ | ✅ | ✅ | ✅ | API + E2E login/restore/logout/refresh | Real sessions → **INCOMPLETE** |
| P-06 | Only the owner; verified + not yet onboarded | No | n/a | n/a | ◐ | ◐ | API validation mirrors every step rule; red-flag DTO tests | Server submit, upload, errors → **INCOMPLETE** |
| P-07 | Exclude self, blocked (both directions), hidden, non-discoverable | Optional | ◐ fake | ✅ | ❌ | ❌ | Feed rules; like/quota concurrency; match creation; DTO has no `likesUser` | Everything → **INCOMPLETE** |
| P-08 | Own likes and Duos only | Yes | ◐ fake | ✅ | ❌ | ❌ | Sections, pagination, blocked removal | Everything → **INCOMPLETE** |
| P-09 | Author-only delete; moderation visibility | Optional | ◐ | ✅ | ❌ | ❌ | Validation, rate limit, report → moderation, author privacy | Everything → **INCOMPLETE** |
| P-10 | Owner | No | n/a | n/a | ❌ | n/a | Component + API | Real data → **INCOMPLETE** |
| P-11 | Owner; immutable fields (DOB) | No | n/a | n/a | ◐ | ◐ | Validation, photo ordering, moderation states | Real data and upload → **INCOMPLETE** |
| P-12 | Owner | Optional | n/a | ✅ | ❌ | n/a | Settings effects (incognito, read receipts), logout revokes, delete/export | Placebo toggles, deletion → **INCOMPLETE** |
| P-13 | Owner | No | n/a | n/a | ❌ | n/a | Filter semantics | Server prefs → **INCOMPLETE** |
| P-14 | Owner; entitlement only from server | Optional | n/a | n/a | ❌ | ❌ | Signature and webhook verification, idempotency, expiry | Razorpay → **INCOMPLETE** |
| P-15 | No | No | n/a | n/a | n/a | n/a | Content review | Remove demo-code copy → **INCOMPLETE** |
| P-16 | No | No | n/a | n/a | n/a | n/a | Legal review | Production privacy notice (DPDP) → **INCOMPLETE** |
| P-17 | No | No | n/a | n/a | n/a | n/a | Content review | Static; legal review → **COMPLETE (static)** |
| P-18 | **Duo members only**; active Duo; not blocked | Yes | ◐ fake | ✅ | ◐ | ❌ | Membership authorization, presence, invitation expiry | Real partner → **INCOMPLETE** |
| P-19 | Duo members only | Yes | ❌ | ✅ | ◐ | ◐ | Idempotent send, ordering, read state, reconnect resync, blocked cannot send | Real messaging → **INCOMPLETE** |
| P-20 | Duo members only | Yes | ❌ | ✅ | ❌ | ❌ | Moment creation rules; wipe on unmatch | Real data → **INCOMPLETE** |
| P-21 | Duo members only | Yes | ✅ | ✅ | ◐ | ◐ | Media sync authority; provider constraints | Provider decision + realtime → **INCOMPLETE** |
| P-22 | Duo members only; **sealed answers** | Yes | ✅ | ✅ | ◐ | ◐ | No answer leaks before reveal; reveal only when both locked | Realtime + sealing → **INCOMPLETE** |
| P-23 | No | No | n/a | n/a | ✅ | ✅ | E2E | **COMPLETE** |

**Result:** of 23 page entries, **20 are INCOMPLETE**, 2 are COMPLETE (Guidelines as static content, 404), and 1 is DEAD (Splash).
