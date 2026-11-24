# 03 · Feature Coverage Matrix

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Each feature is traced UI → state → service → API boundary → backend → database → third party → failure handling → tests (brief, Rule 4).
> Classification words: **REAL** (works against a real system), **MOCKED** (simulated), **LOCAL** (real logic but browser-only persistence), **PARTIAL**, **MISSING**.
> Nothing is REAL today, because the application has no backend.

## 1. Feature trace (30 major features)

| ID | Feature | UI (entry) | State | Service | API boundary (CURRENT) | Backend module (TARGET) | DB (TARGET) | Third party (TARGET) | Failure handling (CURRENT) | Tests in repo | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|
| F-01 | Public landing page | `landing/LandingPage.tsx` | component | none | none | — | — | CDN | none needed | none | LOCAL static; demo content MOCKED |
| F-02 | Welcome / entry | `pages/Welcome.tsx` | — | ProfileRepository (faces) | none | — | — | — | none | none | LOCAL (bundled faces) |
| F-03 | Sign-up with college email + OTP | `SignUpScreen` → `JoinCampusForm`, `OtpStep` | component + `beginVerifiedSignup` | OtpService, CollegeVerificationService | **none** (`MockOtpService`, code `123456`) | auth, colleges, verification | User, AuthIdentity, CollegeDomain, Verification | Cognito (EMAIL_OTP), SES | wrong / expired code, resend cooldown | none | **MOCKED** |
| F-04 | Sign-up with Google + college check | `GoogleOAuthPopup`, `GoogleResultStep` | component | GoogleAuthService, CollegeVerificationService | none (fictional chooser) | auth, verification | AuthIdentity | Google Identity (+ Cognito federation) | connection error, wrong account | none | **MOCKED** |
| F-05 | Human (liveness) check | `HumanIntroStep`, `CameraStep`, `CameraDenied` | component | LivenessService | none (always passes) | verification | Verification | Rekognition Face Liveness (+ Amplify UI) | camera denied / failed + retry | none | **MOCKED** |
| F-06 | Passwordless login + account restore | `LoginScreen` | AppProvider `logInWithVerifiedEmail` | OtpService, AuthService | none (accounts in localStorage) | auth, users | User, AuthIdentity | Cognito, SES | wrong code, no account | none | **MOCKED / LOCAL** |
| F-07 | Log out | Settings → Log out | AppProvider `logOut` (saves state into the account, clears the device) | AuthService | none | auth | (session revocation) | Cognito | none | none | LOCAL |
| F-08 | Onboarding (16 steps, resume) | `Onboarding`, `QuestionStep` + step components | component + draft key | UsernameService, PhotoStore | none | profiles | Profile, ProfilePrompt, ProfileSelection, PrivateRedFlag | — | validation only | none | LOCAL |
| F-09 | Username claim | `UsernameField` | component | UsernameService | none | profiles | Profile.username (unique) | — | "taken" / shape errors | none | **MOCKED** (local list) |
| F-10 | Photo upload and management | `PhotoGrid`, `EditProfile` | photoStore + profile refs | PhotoStore, `lib/image.ts` | none (data URLs in localStorage) | media | MediaAsset, ProfilePhoto | S3, CloudFront, moderation | unreadable / too large / storage full | none | LOCAL + demo photos |
| F-11 | Plan selection and entitlements | `PlanScreen`, `pages/Plan.tsx` | AppProvider `plan`, `choosePlan` | none | none (free switching) | payments | Plan, Subscription, Payment, Entitlement | Razorpay | none | none | **MISSING** (spoofable) |
| F-12 | Like quota | Discover, Plan, Profile, `LikesSheet` | `social.likeQuota` | none (`lib/likeQuota.ts`) | none | matching | QuotaPeriod, Entitlement | — | "No likes left" sheet | none | LOCAL (spoofable) |
| F-13 | Discover deck (like, pass, undo, variants, intro) | `Discover`, `SwipeCard`, `ActionBar`, `PassToast` | AppProvider social | ProfileRepository | none | discovery, matching | Profile, Like, Pass | CDN | empty states; no fetch errors | none | **MOCKED** data, LOCAL rules |
| F-14 | Profile detail + shared context | `ProfileDetail` (`?view=`) | derived `deriveSharedSignals` | ProfileRepository | none | profiles, discovery | Profile | CDN | "Couldn't load this profile." | none | MOCKED data |
| F-15 | Discovery preferences and filters | `Preferences`, `FilterSheet`, `FilterFields` | `social.preferences` | none | none | discovery | DiscoveryPreference | — | none | none | LOCAL |
| F-16 | Matching + Match Moment | `MatchMoment` | `applyLike` → Duo creation | none | none | matching | Like, Duo, DuoMember | — | none | none | **MOCKED** (`likesUser` flag) |
| F-17 | People who like you | `LikesYouRail` (Matches), like back | derived `peopleWhoLikeYou` | ProfileRepository | none | matching | Like | — | none | none | **MOCKED** |
| F-18 | Matches list (4 sections) | `pages/Matches.tsx` | derived `matchSections` (`lib/duo.ts`) | ProfileRepository | none | matching, duos, messaging | Duo, DuoMember, DuoMessage | — | empty state only | none | MOCKED |
| F-19 | Duo home | `DuoLayout`, `DuoHome`, `DuoHero`, `Experiences`, `Invitations`, `MomentsWall` | `duos[]` | DuoPartnerService, DuoSync | none | duos, realtime | Duo, DuoMember, DuoInvitation, SharedMoment | — | "Couldn't find this Duo." | none | **MOCKED** partner |
| F-20 | Duo conversation | `DuoChat` | `duos[].messages` | DuoPartnerService (simulated replies) | none | messaging, realtime | DuoMessage, MessageReaction | — | offline → "failed", tap to retry | none | **MOCKED** |
| F-21 | Duo activities (10 kinds) | `DuoActivity` → 9 screens | `duos[].runs` | DuoPartnerService (answers) | none | activities, realtime | ActivityRun, ActivityAnswer | — | invalid kind screen | none | **MOCKED** |
| F-22 | Music room | `MusicRoom`, `QueueSheet`, `SongSwap` | `duos[].music` + player | MusicService, DuoPartnerService | none | duos, realtime | MusicQueueItem, TrackReaction, DuoMediaState | music provider (decision) | empty queue | none | UI DEMO media + MOCKED partner |
| F-23 | Movie room | `MovieRoom`, `Screening` | `duos[].movie` + player | MovieService, DuoPartnerService | none | duos, activities, realtime | DuoMediaState, ActivityRun | metadata provider (decision) | none | none | UI DEMO + MOCKED |
| F-24 | Invitations and presence | `Invitations`, `DuoHero`, `useRoomPresence` | `duos[].invitations`, `partnerRoom` | DuoSync, DuoPartnerService | none | duos, realtime | DuoInvitation (+ presence in Redis) | — | expiry after 24 h | none | **MOCKED** |
| F-25 | Shared moments | `MomentsWall`, `DuoMoments`, `MomentDetailSheet` | `duos[].moments` | none | none | activities / duos | SharedMoment | — | none | none | LOCAL |
| F-26 | Confessions wall | `Confessions`, `ComposerSheet`, `ConfessionCard`, `ConfessionActionsSheet` | `useConfessions` | ConfessionService | none | confessions, moderation | Confession, ConfessionLove, Report | — | **none** | none | LOCAL + seeded MOCK wall |
| F-27 | Safety: report, block, unblock, hide, mute, unmatch | `SafetySheet`, `SafetyFlows`, `DuoSettingsSheet`, Settings blocked sheet | `blockedIds`, `passedIds`, Duo status | none | none | moderation, matching, duos | Report, Block, ModerationAction | — | none | none | LOCAL; **reports discarded** |
| F-28 | Own profile + Edit profile | `Profile`, `EditProfile` | `currentUser`, `updateCurrentUser` | PhotoStore | none | profiles, media | Profile, ProfilePhoto | CDN | photo errors | none | LOCAL |
| F-29 | Settings (notifications, incognito, read receipts, appearance, account, developer) | `Settings` | `settings` | none | none | users, notifications | UserSettings | — | none | none | LOCAL; **toggles are placebo** |
| F-30 | Reading pages, 404, error boundary | `Help`, `Privacy`, `Guidelines`, `NotFound`, `ErrorBoundary` | — | Otp (`demoCode` only) | none | — | Consent (notice version) | — | ErrorBoundary | none | Static (Help/Privacy need rewrite) |

**Count:** 30 major features; 0 REAL, 30 depend on mocked, local or missing behaviour for production.

---

## 2. Discover audit (brief §12)

| Question | CURRENT finding | Evidence | Label |
|---|---|---|---|
| Candidate source | `profileRepository.list()` returns 14 bundled fictional students | `services/index.ts:40-42`, `data/profiles.ts` | VERIFIED, MOCKED |
| Hardcoded profiles / mock arrays | Yes, `PROFILES` (486 lines) | `data/profiles.ts` | VERIFIED |
| Random selection | **None.** Order = hidden relevance score from shared signals, then a stable FNV-1a hash tiebreak (deterministic) | `lib/discovery.ts:69-99`, `lib/hash.ts` | VERIFIED |
| Frontend-only filtering | Yes. "Show me" (men/women/everyone) + 6 filter groups (any-of within a group, AND across groups) | `lib/discovery.ts:17-43` | VERIFIED |
| Excluded from the deck | liked ∪ passed ∪ blocked ∪ matched (never shown again) | `lib/discovery.ts:62`, `Discover.tsx` | VERIFIED |
| Profile cards | 4 layouts (photo / prompt / shared / gallery), fixed per profile | `lib/discovery.ts:101-109`, `ProfileCardFace.tsx` | VERIFIED |
| Swipe / Like / Pass | `SwipeCard` gestures + `ActionBar`; `likeProfile` → `applyLike`; `passProfile` → `applyPass` | `state/social.ts:127-159` | VERIFIED |
| Undo | Only the most recent action, and only if it was a pass | `state/social.ts:141-142, 161-176` | VERIFIED |
| View profile | `?view=<id>` overlay → `ProfileDetail` with shared signals | `Discover.tsx:59` | VERIFIED |
| "Why you're seeing them" | Shared-context signals (`lib/sharedContext.ts`) shown as plain reasons; the numeric relevance is **never** shown (AGENTS.md rule) | `lib/sharedContext.ts`, AGENTS.md | VERIFIED |
| Likes You | Moved to the top of Matches (`LikesYouRail`), powered by the static `likesUser` flag | `lib/discovery.ts:45-58` | VERIFIED, MOCKED |
| Empty / no-profile | `DeckEmptyState`: `exhausted`, `filtered` ("No one fits these filters right now."), `none` ("No one here yet.") | `DeckEmptyState.tsx:4-23` | VERIFIED |
| No-like-quota state | `LikesSheet` links to `/plan` | `LikesSheet.tsx:36` | VERIFIED |
| Loading | Fake timer `useSimulatedLoad("discover")` + `ProfileCardSkeleton` | `Discover.tsx:70,237` | VERIFIED, MOCKED |
| Pagination / infinite load | **None.** The whole list is in memory | — | MISSING |
| Duplicate prevention | Client-side `excluded` set + `likedIds.includes` | `social.ts:134` | VERIFIED (client only) |
| localStorage | liked, passed, blocked, lastPass, quota, preferences all in `campus_crush_state_v1` | `state/persistence.ts:129-151` | VERIFIED |
| Simulated matching | Match iff `profile.likesUser` | `social.ts:144` | VERIFIED, MOCKED |
| Viewer discoverable? | **No.** The viewer never appears in anyone's deck (single-player simulation) | architecture | VERIFIED |
| Gender model | Onboarding offers 5 identities + custom, but `DiscoveryProfile.gender` is `"woman" \| "man"` and "Show me" filters only on that | `types/profile.ts:23`, `lib/discovery.ts:17-23` | VERIFIED; product gap G-27 |
| Only discovery mechanism | Yes. No Explore, search or directory exists (AGENTS.md) | `AppShell` tabs | VERIFIED; **keep it this way** |

**What the backend must own (TARGET):**
- **Candidate eligibility:** same college, verified, onboarded, not suspended, discoverable (incognito rules), not self, and no block in either direction.
- **Exclusions:** already liked, passed, or in a Duo. Reported/hidden profiles are excluded per reporter.
- **Ranking:** preferences and filters apply server-side. Relevance ranking stays **hidden**: no score in any response.
- **Paging:** cursor pagination with a stable ordering per session (no reshuffle mid-swipe).
- **Pass and undo:** passes are persisted, and the last pass can be undone (bounded window).
- **Response content:** the public profile DTO plus display signals (see [07](07_API_COVERAGE_MATRIX.md) D1). It must **never** carry `likesUser`, the ranking score, or private fields.
- **Product decision required:** two-way "Show me" (should A see B if B doesn't want to see A's gender?) and how non-binary identities are discoverable (INFERRED requirement, UNKNOWN decision).

## 3. Like and quota audit (brief §13)

| Question | Answer (CURRENT) | Evidence | Label |
|---|---|---|---|
| Where is quota stored? | `social.likeQuota = { remaining, periodStart }` inside localStorage `campus_crush_state_v1` | `state/persistence.ts:146-147` | VERIFIED |
| Where is it calculated? | `lib/likeQuota.ts`: week = 7 days, "month" = **30 days rolling** from `periodStart`; refreshed on read | `lib/likeQuota.ts:7-25`; `AppProvider.tsx:872-875` | VERIFIED |
| Where is it displayed? | Plan page ("likes left"), Profile, Discover's out-of-likes sheet | probe 3 (Plan shows 9999) | VERIFIED |
| Who decrements it? | The browser: `applyLike` subtracts 1 | `state/social.ts:137-143` | VERIFIED |
| Does the frontend control quota? | **Yes, entirely** | — | VERIFIED |
| Does localStorage control quota? | **Yes.** Editing it gave 9999 likes | probe 3 | VERIFIED |
| Can it be manipulated without devtools? | **Yes.** `choosePlan` sets `remaining` to the plan's full allowance **every time a plan is chosen**, and plans are free to switch, so toggling plans refills likes indefinitely | `AppProvider.tsx:313-324`; `pages/Plan.tsx:84` | VERIFIED (code) |
| Does a quota reset exist? | Yes, a rolling refill when `now ≥ periodStart + period`. Changing the device clock also refills it | `lib/likeQuota.ts:23-25` | VERIFIED / INFERRED (clock) |
| Duplicate likes possible? | No within one state (`likedIds.includes`); **yes across tabs/devices** (independent copies, last write wins) | `social.ts:134` | VERIFIED / INFERRED |
| Race conditions? | Client: two tabs can each spend "the last like" (INFERRED). Server (TARGET): concurrent `POST /likes` could double-spend without an atomic guard | — | INFERRED |
| Only likes spend quota | Passing, viewing and browsing are free | `config/plans.ts:4`, `lib/likeQuota.ts:1-2` | VERIFIED |

**Server-authoritative design required (TARGET):**
1. Entitlement is resolved server-side (`Entitlement` derived from `Subscription` state or the Free default). The plan never comes from the client.
2. A `QuotaPeriod(userId, periodStart, periodEnd, allowance, used)` row is created lazily per period. The period rules must be decided explicitly:
   - rolling 7 / 30 days, as today; or
   - calendar week and month; or
   - aligned to the subscription billing cycle.

   Record the decision; today's rolling "month" is 30 days, which drifts from a real billing month.
3. `POST /v1/likes` runs in one transaction:
   - Insert the `Like` with a unique `(fromUserId, toUserId)`; a duplicate returns the existing outcome with no spend.
   - `UPDATE quota_period SET used = used + 1 WHERE id = ? AND used < allowance`; zero rows means `no_likes`.
   - Check for a reciprocal like and create the Duo.
   - Accept an `Idempotency-Key` header for retried taps.
4. Upgrades change the allowance for the **current** period; they are not a free refill loop. Refill only on a verified payment or a period rollover (a product decision to document).
5. Rate-limit likes separately from quota (abuse control).

## 4. Match audit (brief §14)

```mermaid
sequenceDiagram
    autonumber
    participant V as Viewer (browser)
    participant S as AppProvider / social.ts (CURRENT)
    participant P as data/profiles.ts
    V->>S: likeProfile(profile)
    S->>S: withFreshQuota, then: already liked? no likes left?
    S->>S: add id to likedIds, remaining minus 1
    S->>P: read profile.likesUser (static flag)
    alt likesUser === true
        S->>S: exists = duos.some(profileId)
        S->>S: if no Duo yet → newDuo(profileId) with id duo-{profileId}
        S-->>V: outcome "matched" → MatchMoment → navigate /duo/duo-{id}
    else likesUser === false
        S-->>V: outcome "liked" (nothing ever happens later)
    end
```

| Question | Answer | Label |
|---|---|---|
| Truly implemented? | **No.** "B likes A" is not an event; it is a static boolean on bundled data | VERIFIED |
| Classification | Simulated, deterministic mock, local. The rule (mutual like ⇒ match ⇒ Duo) is correct; the data is fake. **Not backend-ready** | VERIFIED |
| Duplicate match protection | `exists` check + deterministic `duoIdFor(profileId)` (client) | VERIFIED |
| Duplicate Duo creation | Prevented locally only. TARGET needs a unique pair `(least(a,b), greatest(a,b))` constraint and creation inside the like transaction | VERIFIED / TARGET |
| State transitions (CURRENT) | none → liked → matched (Duo `active`) → `ended` (unmatch, content wiped) or removed (block). Unblock does not restore the Duo | VERIFIED (`social.ts:187-236`) |
| Match Moment | Rendered from the like outcome; "Start your Duo" navigates to the Duo with `fromMatch` | VERIFIED (`Discover.tsx:317`, `Matches.tsx:308`) |
| Other person notified? | No other person exists | VERIFIED |

**TARGET sequence:** see diagram 5 in [22_DATA_FLOW_DIAGRAMS.md](22_DATA_FLOW_DIAGRAMS.md#5-like--match-flow-proposed). In short, the like and the reciprocal-like check run in one serialisable step (row lock on the pair, or `INSERT … ON CONFLICT` plus a re-check). When the like is mutual, the server:
- creates the `Duo` and both `DuoMember` rows;
- emits `match:new` to both users;
- writes an outbox notification for the other user.

## 5. Matches screen audit (brief §15)

| Element | CURRENT implementation | Data origin | Label |
|---|---|---|---|
| People who like you | `LikesYouRail`; like back → Match Moment | `peopleWhoLikeYou(profiles, excluded, genderPref)` over `likesUser` | MOCKED |
| New matches | Duos with no activity yet | `lib/duo.ts` `matchSections` | LOCAL |
| Active Duos | Duos with runs, moments or invitations | same | LOCAL |
| Conversations | Duos with messages only | same | LOCAL |
| Past matches | Ended (unmatched) Duos. Blocked Duos are removed entirely | same | LOCAL |
| Match cards → Duo | `navigate(duoPath(duo.id))` (`Matches.tsx:105`) | — | VERIFIED |
| Match detail | Profile overlay `?view=` | ProfileRepository | MOCKED |
| Empty state | "No matches yet." + Discover CTA (`Matches.tsx:139-150`) | — | VERIFIED |
| Loading | Fake skeleton (`useSimulatedLoad("matches")`) | — | MOCKED |
| Pagination | None | — | MISSING |
| Unmatch / block / report | From the Duo settings sheet and profile detail (not on the list itself) | — | VERIFIED |

## 6. Safety and moderation audit (brief §24)

| Capability | CURRENT behaviour | Mock behaviour | Backend requirement (TARGET) | DB (TARGET) | Admin requirement |
|---|---|---|---|---|---|
| Report profile | `SafetyFlows`: 5 reasons + optional detail (≤ 300) → confirmation → `hideProfile` (added to `passedIds`) | "In this demo, reports stay on your device" (`SafetyFlows.tsx:101`); **nothing is sent** | `POST /v1/reports`: persist, dedupe per reporter+subject, auto-hide for the reporter, triage priority (e.g. "Harassment or threats") | Report, ModerationCase | Queue, assignment, actions, SLA, audit |
| Report confession | 4 reasons → hidden locally | **Reason discarded** (`LocalConfessionService.ts:124-129`) | Same endpoint (`subjectType=confession`); threshold auto-hide (product decision) | Report | same |
| Block | Removed from discovery, Likes You and matches; Duo deleted locally | Only the blocker's device knows | Bidirectional enforcement on **every** query and command (see matrix below) | Block | Visible in the user's case history |
| Unblock | Back in discovery as new; like/pass forgotten; the Duo doesn't return | local | Server semantics must match (and must not re-open the old Duo) | Block (soft delete) | — |
| Mute (Duo) | `duo.muted` flag | No notifications exist, so the effect is nil | Suppress notifications for that Duo | DuoMember.muted | — |
| Unmatch | Duo `ended`; messages, runs, moments wiped locally | local | End for **both** members; remove content from both views; **retain for a legal/safety hold** if reported (policy decision) | Duo.status, retention job | Access for case review |
| Account restriction (warn / suspend / ban) | **MISSING** | — | User.status, enforcement middleware, session revocation | User, ModerationAction | Required |
| Content moderation (photos, confessions, bios) | Client regex guard for confessions only (`lib/confessions.ts`) | — | Server validation + moderation pipeline (automated labels + human review) | MediaAsset.moderation, Confession.status | Required |
| Safety UI | Present and polished | — | Keep | — | — |
| Moderation UI | **MISSING** | — | Admin console | — | Required (P0 minimal, P1 full) |

**Can a blocked user still interact? (brief §24)**

CURRENT: the blocked person is a bundled profile with no agency, so the question can only be asked of the TARGET system. Each channel below must be enforced server-side in both directions.

| Channel | CURRENT (blocker's device) | TARGET enforcement |
|---|---|---|
| Discover | Hidden from the blocker | Neither sees the other (feed query excludes blocks both ways) |
| Like | Blocked profile can't be liked from the deck | `POST /likes` rejects when a block exists either way (return a generic "not available") |
| Likes You | Hidden | Excluded both ways |
| Message | Duo removed, so there's no chat | `POST /messages` → 403 when the Duo is not active or a block exists; socket room membership revoked immediately |
| Invite / rooms / activities | Duo removed | Same 403 + socket eviction |
| Profile view (`?view=`) | Deep link would still resolve a bundled profile (UNKNOWN whether blocked ids are filtered in the overlay) | `GET /profiles/{id}` → 404 for blocked pairs |
| Confessions | **Not integrated with blocks** (VERIFIED: `LocalConfessionService` never reads `blockedIds`) | Product decision: hide the blocked user's confessions from the blocker (the author stays pseudonymous) |
| Notifications | none exist | Suppress all notifications between the pair |

## 7. Settings and account audit (brief §25)

| Feature | CURRENT | Real or local | TARGET |
|---|---|---|---|
| Profile editing | Edit profile. DOB, gender and red flags are **not** editable after onboarding; college is free text | LOCAL | PR4. College derived from verified membership; decide editability of identity and red flags |
| Account visibility (incognito) | Toggle stored, **not applied** anywhere | Placebo | Implement (hide from Discover except people you liked) or remove before launch |
| Notification settings | 4 toggles (matches, messages, likes, suggestions) stored, **not applied** (no notifications exist) | Placebo | UserSettings + notification pipeline |
| Read receipts | Toggle stored, **not applied**. The simulated partner marks messages "read" regardless | Placebo | Server honours it (don't emit `message:read` to the partner when off; product rule for symmetry) |
| Appearance (dark) | Toggle stored, **not applied** | Placebo | Client-only preference; implement or hide |
| Log out | Saves the whole local state into the local account, then clears the device | LOCAL | A6: revoke tokens; client cache cleared |
| Deactivate | **MISSING** | — | Hide from discovery, keep data (U2 `visibility=paused`) |
| Delete account | **MISSING** ("erase all demo data" is a device reset, not an account deletion) | — | U3 with grace period, erasure job, DPDP rights (see [11](11_SECURITY_AUDIT.md) §7) |
| Block list | Blocked sheet with Unblock | LOCAL | B2, B3 |
| Subscription settings | Plan page switches plans freely; no cancel or renewal info | LOCAL | PY2, PY6 |
| Data handling | Privacy page describes the prototype accurately ("there isn't [a server] yet") | Static | Production notice, consent, export (U4) |
| Developer tools | "reset discovery demo", "erase all demo data" | UI DEMO | Remove or gate to non-production builds |

## 8. Confessions (feature detail)

| Aspect | CURRENT | Evidence |
|---|---|---|
| Wall content | 106-line seed with fabricated `loves` counts, dated relative to the first visit + this device's posts | `data/confessions.ts`, `LocalConfessionService.ts:75-99` |
| Posting | 10–280 characters; blocks @handles, emails, 10-digit phones; posts as `@username` | `lib/confessions.ts`; `ComposerSheet.tsx:78` |
| Love | Toggle stored on the device | `:111-117` |
| Delete | Own posts only (only own posts are stored) | `:119-122` |
| Report | Hides locally; **reason discarded** | `:124-129` |
| Loading / error | Skeleton + simulated latency; **no error handling or rollback** (`hooks/useConfessions.ts`) | VERIFIED |
| **Pseudonymity risk** | Confessions show `@username` (`ConfessionCard.tsx:49`), and the **same handle is shown on Discover cards** (`ProfileCardFace.tsx:120`) and profile detail (`ProfileDetail.tsx:259`). Anyone can connect a confession to a person's profile. Users may assume the wall is anonymous | VERIFIED (code); impact INFERRED |

TARGET: persist server-side with author id **SYSTEM ONLY** (never in responses). The server repeats validation. Add per-user rate limits, a moderation pipeline and report thresholds. Product decision on the pseudonymity question: a separate confession alias, or explicit copy that the handle is public.

## 9. State management audit (brief §27)

**Stores:** one React context (`AppProvider`, 1,015 lines) plus component state. No Redux, Zustand or React Query (VERIFIED: `package.json`). **Browser storage:** 5 localStorage keys; **no sessionStorage, IndexedDB or cookies** (VERIFIED by grep). **URL state:** path params (`duoId`, `room`, `activity`), `?view=` overlays, and `location.state` (`canGoBack`, `fromMatch`, `launched`, `verifiedEmail`).

Classification: **UI-only** · **Session** · **Server** (must be owned by the backend) · **Persistent domain** (currently persisted locally) · **Temporary** · **Mock**.

| State field | Where (CURRENT) | CURRENT class | TARGET owner |
|---|---|---|---|
| `onboardingComplete` | `campus_crush_state_v1` | Session / persistent | **Server** (derived from `Profile.onboardingCompletedAt`) |
| `currentUser` (UserProfile incl. email, birthday, red flags) | same | Persistent domain | **Server** (client caches the owner's own copy) |
| `activeAccountEmail` | same | Session | **Server** (session identity from token) |
| `signupDraft` | same | Temporary | Temporary (client) |
| `settings.notifications / incognito / readReceipts` | same | Persistent domain (placebo) | **Server** (UserSettings) |
| `settings.appearance` | same | UI-only | Client (optionally synced) |
| `plan` | same | Persistent domain | **Server** (Entitlement) |
| `social.preferences` | same | Persistent domain | **Server** (DiscoveryPreference) |
| `social.likedIds / passedIds / blockedIds` | same | Persistent domain | **Server** (Like, Pass, Block) |
| `social.lastPass` | same | Temporary | **Server** (undo endpoint) |
| `social.likeQuota` | same | Persistent domain | **Server** (QuotaPeriod) |
| `social.duos[]` shared parts (status, messages, runs, moments, invitations, music, movie, savedPlanRunId) | same | Persistent domain | **Server** (Duo aggregate) |
| `social.duos[]` per-member parts (lastSeenAt, momentsSeenAt, muted, roomVisits) | same | Persistent domain | **Server** (DuoMember) |
| `social.duos[].starter` | same | UI-only suggestion | Client |
| `social.duos[]` simulation (`pendingReply`, `partnerReplies`, `partnerEvents`, `partnerRoom`, `music.partnerListening`, `movie.partnerWatching`) | same | **Mock** | Delete; replaced by real events and presence |
| `social.flags` (intro seen, first Duo welcome, first match) | same | UI-only persistent | Client (or UserSettings to sync across devices) |
| `clock` | AppProvider memory | **Mock** (simulation tick) | Delete |
| Onboarding draft | `campus_crush_onboarding_draft_v1` | Temporary | Client (optional server draft, P2) |
| Photos (data URLs) | `campus_crush_photos_v1` | Persistent domain | **Server** (S3 + MediaAsset) |
| Confession wall (posts, loves, hidden) | `campus_crush_confessions_v1` | Persistent domain | **Server** |
| Accounts (profile + whole-state `progress` snapshot) | `campus_crush_accounts_v1` | **Mock** (local account DB) | **Server** (User; no state snapshots) |
| Derived: queue, `matchSections`, shared signals, presence, recommendations, refreshed quota | memo in components/provider | Derived | Queue, presence, quota: server. Display derivations: client |
| Player state (MusicPlayer / ScreeningPlayer) | service singletons | UI-only | Client, with shared play state synced via realtime |
| `LocalPhotoStore` map, confession fallback | memory | Cache | Replaced by an HTTP cache |
