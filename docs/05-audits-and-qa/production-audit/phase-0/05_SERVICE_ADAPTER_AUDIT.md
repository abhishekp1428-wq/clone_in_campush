# 05 · Service / Adapter Architecture Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Source of truth: `frontend/src/services/**` and the composition root `services/index.ts` (VERIFIED, read in full).

## 1. Summary

The prototype follows a clean **interface + composition-root** pattern. The UI imports service *instances* from `@/services`, and implementations are chosen in one file (`services/index.ts:34-59`). This is the right seam for a backend migration. It is **not sufficient on its own**, for three reasons:

1. **Several interfaces have prototype-shaped contracts** and cannot be kept as they are:
   - synchronous reads: `ProfileRepository.list/getById`, `PhotoStore.save/resolve`;
   - a boolean OTP verification with no session or token;
   - a stream-driven liveness challenge that doesn't match the Rekognition session model;
   - an account "restore" that copies an opaque snapshot (`progress: unknown`).
2. **Most business state bypasses the services entirely.** Likes, passes, blocks, quota, plan, Duos, messages, activities, rooms and moments are pure functions in `state/**` persisted by `AppProvider`. There is **no service interface for them**. The real "API surface" is `AppContextValue` (`state/app-context.ts`, ~60 commands); see [07](07_API_COVERAGE_MATRIX.md) §2.
3. **One interface must be deleted, not replaced:** `DuoPartnerService` simulates the other person. In production the other person is a real user whose actions arrive over realtime.

**Count:** 13 service interfaces (+ 3 sub-interfaces: `GoogleSignInSession`, `MusicPlayer`, `ScreeningPlayer`) and 1 storage module.

## 2. Interface-by-interface audit

| # | INTERFACE | CURRENT IMPLEMENTATION | MOCK impl. | LOCAL impl. | CONSUMERS (VERIFIED by import) | DATA CONTRACT (CURRENT) | PRODUCTION IMPLEMENTATION REQUIRED | Keep the interface? | STATUS |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `AuthService` | `LocalAuthService` | — | yes | `state/AppProvider.tsx` | `openAccount(email,name)`, `findAccount(email): Promise<AccountSummary\|null>`, `saveProfile`, `saveProgress(email, unknown)`, `forgetAll()`. **No session, no token, no user id** | `HttpAuthService` over `/v1/auth/*` + `/v1/me` (Cognito behind the backend) | **No: redesign.** Replace with `SessionService` (`startEmail`, `verifyEmail`, `signInWithGoogle`, `current()`, `refresh()`, `logout()`); delete `saveProgress` / `forgetAll` | PARTIALLY COMPLETE (interface), implementation MOCKED |
| 2 | `OtpService` | `MockOtpService` | yes | — | `components/signup/OtpStep.tsx`, `pages/auth/SignUpScreen.tsx`, `pages/auth/LoginScreen.tsx`, `pages/Help.tsx` | `sendCode(email) → {expiresAt}`, `resendCode`, `verifyCode(email, code): Promise<boolean>`, `demoCode?` | Merge into the session service: `verifyEmail` returns a **session** (or sets cookies) and `{ isNewUser, onboardingState }`; typed errors (`code_invalid`, `code_expired`, `too_many_attempts`, `rate_limited`, `domain_not_allowed`) | **Partially.** Keep send/resend shapes; change `verifyCode`'s result; remove `demoCode` | MOCKED |
| 3 | `GoogleAuthService` (+ `GoogleSignInSession`) | `MockGoogleAuthService` | yes | — | `pages/auth/SignUpScreen.tsx` | `startSignIn() → { connect(signal), connectAccount(email, signal) } → {ok}` | Google Identity Services (or Cognito hosted federation) → **ID token / auth code** sent to `POST /v1/auth/google`; server verifies `aud`, `iss`, `exp`, `email_verified`, `hd` | **No: redesign.** `connectAccount(email)` (typing an email) has no real equivalent; the result must carry a credential, not `{ok}` | MOCKED |
| 4 | `CollegeVerificationService` | `DomainCollegeVerificationService("mitsgwl.ac.in")` | — | yes (client check) | `SignUpScreen`, `LoginScreen` | `isCollegeEmail(email): boolean` (sync), `verifyGoogleAccount(email) → {verified}` | Server-side allow-list; client keeps `isCollegeEmail` as a **UX hint** fed by `GET /v1/colleges`; `verifyGoogleAccount` disappears (the server decides during A4) | **Partially** (hint only) | PRODUCTION RISK |
| 5 | `LivenessService` | `MockLivenessService` | yes | — | `components/signup/CameraStep.tsx` | `runChallenge(stream: MediaStream, {onStep,onPass,onFail}) → {cancel, fail}` with 6 blink-based steps | Backend `CreateFaceLivenessSession` → client Amplify `FaceLivenessDetector(sessionId, region)` (it owns the camera and challenge UI) → backend `GetFaceLivenessSessionResults` decides pass/fail | **No: redesign.** The provider owns the camera stream and guidance UI; the service becomes `createSession() → {sessionId, region}` + `complete(sessionId) → {status}` | MOCKED |
| 6 | `ProfileRepository` | `LocalProfileRepository(PROFILES)` | — | yes (bundled data) | `Discover`, `Matches`, `Welcome`, `Settings`, `DuoLayout`, `AppProvider` | **sync** `list(): readonly DiscoveryProfile[]`, `getById(id)` | `HttpProfileRepository`: `feed(cursor, filters) → Page<PublicProfile + signals>`, `get(id) → PublicProfile` (async, errors, 404 for blocked or unavailable) | **No: async + paged.** Callers must handle loading and errors (feeds into G-21/G-22) | MOCKED |
| 7 | `PhotoStore` | `LocalPhotoStore` | — | yes | `components/onboarding/PhotoGrid.tsx`, `hooks/useImageFallback.ts`, `main.tsx` (prune) | **sync** `save(dataUrl) → ref\|null`, `resolve(src) → url`, `prune()` | `MediaService`: `requestUpload({contentType,size}) → {uploadId,url,fields}`; client PUT/POST to S3; `complete(uploadId) → MediaAsset{id,status}`; `resolve` returns CDN URLs (no local refs); `prune` disappears (server lifecycle) | **No: async upload pipeline** | PRODUCTION RISK |
| 8 | `UsernameService` | `LocalUsernameService` | — | yes | `components/onboarding/UsernameField.tsx` | `check(handle) → "available"\|"taken"`, `suggest(name, count)` | `GET /v1/usernames/{h}/availability`, `GET /v1/usernames/suggestions`; final claim enforced by a unique index at PR3 | **Yes** (already async and treated as advisory; add `"invalid"` and `"error"`) | Interface OK; impl. MOCKED |
| 9 | `ConfessionService` | `LocalConfessionService` | seed wall | yes | `hooks/useConfessions.ts` (+ `resetConfessionsDemo` in AppProvider) | `list()`, `post(text, username)`, `toggleLove(id)`, `remove(id)`, `report(id, reason)` | `HttpConfessionService`: `list(cursor, sort)`, `post({text, idempotencyKey})` (**username from the session, not a parameter**), `love(id, on)`, `remove(id)`, `report` via `/v1/reports` | **Mostly** (add pagination and remove the `username` parameter) | Interface OK; impl. LOCAL |
| 10 | `DuoSync` | `LocalDuoSync` | — | yes (in-tab bus) | `state/AppProvider.tsx`, `hooks/useDuoEvents.ts` | `publish(DuoEvent)`, `subscribe(duoId, listener)` | `SocketDuoSync` (Socket.IO client): `subscribe` joins the `duo:{id}` room; server-originated events; `publish` becomes a command emit with ack. Add connection-state events (`connected`, `reconnecting`, `resynced`) | **Yes** (plus a connection-status channel) | PROTOTYPE LOGIC |
| 11 | `DuoPartnerService` | `MockDuoPartnerService` | yes | — | `state/AppProvider.tsx`, `pages/duo/DuoLayout.tsx` (pace), `components/duo/activities/ChoiceGame.tsx` (thinkingMs), `components/duo/rooms/movie/MovieRoom.tsx` (screeningReactions) | 18 methods: pace, delays, choices, answers, two truths (`lieIndex`), song picks, reactions, invitations, next reply | **None.** The partner is a real user | **Delete** | MOCKED (must be removed) |
| 12 | `MusicService` (+ `MusicPlayer`) | `MockMusicService` (SynthPlayer) | yes | — | `MusicRoom`, `QueueSheet`, `SongSwap`, `MovieRoom`, `DuoLayout`, `hooks/useMediaPlayers.ts` | `catalog()`, `track(id)`, `player` (load/prepare/play/pause/seek/volume/onEnded), `sourceLabel` | Depends on the provider decision ([09](09_EXTERNAL_INTEGRATION_MATRIX.md) §3). Shared play state (queue, current track, playing, position) moves to the Duo via realtime; the player stays local per device | **Yes** (interface is provider-neutral; `catalog()` becomes async and searchable) | UI DEMO |
| 13 | `MovieService` (+ `ScreeningPlayer`) | `MockMovieService` (DemoScreeningPlayer) | yes | — | `MovieRoom`, `DuoLayout`, `hooks/useMediaPlayers.ts` | `catalog()`, `movie(id)`, `player`, `sourceLabel` | Split **metadata** (catalogue/search; TMDB only under a commercial agreement) from **playback** (no streaming rights today; decide if "watch together" means external viewing with a shared timer) | **Partially** (split metadata from player) | UI DEMO |
| — | `storage.ts` (module, not an interface) | localStorage wrapper | — | yes | persistence, onboarding draft, local services | `readStoredJson`, `tryWriteStoredJson`, `writeStoredJson`, `removeStored` | Keep for UI preferences only; add an `ApiClient` (fetch wrapper with auth, retries, error contract, idempotency keys) | Keep (reduced scope) | PROTOTYPE LOGIC |

### 2.1 Missing interfaces (business state with no service boundary, VERIFIED)

`state/social.ts`, `state/duo/*` and `AppProvider` mutate these directly. TARGET needs **new** client services:

| New client service (TARGET) | Replaces | Backed by |
|---|---|---|
| `DiscoveryService` | `buildQueue` over bundled profiles; `passedIds`, `lastPass` | D1–D4 |
| `LikeService` | `applyLike`, `likeQuota`, `peopleWhoLikeYou` | L1–L3 |
| `MatchService` | `matchSections`, `applyUnmatch` | MA1, MA2 |
| `SafetyService` | `applyHide`, `applyBlock`, `applyUnblock`, local reports | R1, B1–B3 |
| `DuoService` | `duos[]` aggregate, rooms, invitations, seen and mute | DU1–DU11 + socket |
| `MessageService` | `applySendMessage`, `applyRetryMessage`, reactions | MS1–MS4 + socket |
| `ActivityService` | `state/duo/activities.ts` | AC1–AC5 + socket |
| `MomentService` | `duos[].moments` | MO1, MO2 |
| `EntitlementService` / `BillingService` | `plan`, `choosePlan` | PY1–PY6 |
| `SettingsService` | `settings` | U2 |
| `ProfileService` (own profile) | `currentUser`, `completeOnboarding`, `updateCurrentUser` | PR3–PR5 |
| `NotificationService` | none (missing) | N1–N3 + socket |

**Recommendation:** keep `AppContextValue`'s command names as the UI-facing contract where possible. Re-implement the provider as a thin orchestrator over these services and a server-state cache (a query cache such as TanStack Query is a reasonable TARGET choice; evaluate in Phase 4). The pure rules in `state/**` stay useful as **optimistic-update helpers and as the specification for server rules**, but they must not remain the source of truth.

## 3. API contract gap analysis (brief §32)

| Frontend service | CURRENT contract | REQUIRED production contract | Missing fields | Security sensitivity | Pagination | Sorting | Filtering | Error contract | Idempotency |
|---|---|---|---|---|---|---|---|---|---|
| Auth / session | email + boolean | `{ user: {id, email, collegeId, status}, onboardingState, verification: {email, liveness}, entitlement }` + httpOnly cookies (or tokens) | user id, session expiry, verification state, account status | **High** (credentials) | — | — | — | RFC 9457 problem+json with `code` (`code_invalid`, `code_expired`, `rate_limited`, `domain_not_allowed`, `account_suspended`) | Start/resend: rate-limited, not idempotent; verify: single-use code |
| OTP | `verifyCode → boolean` | folded into the session service (above) | session | High | — | — | — | as above | — |
| Google | `{ok}` | `POST /v1/auth/google {idToken \| code, nonce}` → session | credential, nonce | High | — | — | — | `hd_not_allowed`, `email_unverified`, `token_invalid` | nonce single-use |
| College | sync boolean | `GET /v1/colleges → [{id, name, domains[]}]` (public hint) | college id | Low (public) | — | — | — | standard | — |
| Liveness | callbacks | `POST /v1/verification/liveness/sessions → {sessionId, region}`; `POST …/{id}/result → {status: passed\|failed\|retry, attemptsLeft}` | session id, attempts, status | **High** (biometric) | — | — | — | `session_expired`, `too_many_attempts` | one result per session |
| Profiles (discovery) | `DiscoveryProfile` incl. `likesUser`, binary gender | `PublicProfile {id, name, username, age, identity?, program, year, college, city?, campusLocation?, intent, interests[], vibes[], rhythms[], hangouts[], prompts[], bio, photos[{url, w, h}], verified: {college, human}}` + `signals[]` | photo dimensions, verification detail, identity model | **Must never include**: `likesUser`, DOB, email, red flags, ranking score, report/block state, liveness data | **Cursor** (feed) | server relevance (hidden) | server filters (prefs) | 404 for unavailable/blocked; 403 unverified | GET only |
| Own profile | `UserProfile` (includes red flags, email) | `PrivateProfile` = PublicProfile + `birthDate`, `email`, `redFlags[]`, `customRedFlag`, `settings`, `completeness` (owner-only) | version / etag | **High** (private fields) | — | — | — | 409 username taken; 422 validation (per-field) | PUT with `If-Match` (optimistic concurrency); onboarding submit idempotent |
| Photos | sync data URL | Upload session → S3 → `MediaAsset {id, status: pending\|approved\|rejected, url?}` | status, moderation, dimensions | High (faces; EXIF) | — | position | — | 413 too large, 415 type, 422 rejected | uploadId |
| Usernames | availability | `{available: boolean, reason?: "taken"\|"reserved"\|"invalid"}` | reason | Low | — | — | — | 429 | GET |
| Likes | local | `POST /v1/likes {profileId}` → `{outcome: liked\|matched\|no_likes, quota:{remaining, resetsAt}, duo?: {id}}` | quota snapshot, duo id | Medium | — | — | — | 409 already liked (returns the existing outcome), 403 blocked/unavailable, 402/403 `no_likes` | **`Idempotency-Key` required** |
| Likes received | `peopleWhoLikeYou` | `GET /v1/likes/received?cursor` → PublicProfile[] | — | Medium (reveals interest) | Cursor | newest | gender pref | standard | GET |
| Passes / undo | local | `POST /v1/discovery/passes`, `DELETE /v1/discovery/passes/last` | — | Low | — | — | — | 409 nothing to undo | idempotent per profile |
| Matches | derived | `GET /v1/matches?section=&cursor` → `{duoId, profile, lastMessage?, unread, state, lastActivityAt}` | unread counts | Medium | Cursor | lastActivityAt | section | standard | GET |
| Duo | whole aggregate in memory | `GET /v1/duos/{id}` snapshot + socket deltas; per-member fields separated | version for resync | **High** (private space) | messages/moments paginated separately | — | — | 403 not a member; 410 ended | commands carry `clientCommandId` |
| Messages | local array | `POST {clientMessageId, text}` → Message; `GET ?before=&limit=` | server id, seq, delivery/read status | High | **Cursor by seq** | seq asc | — | 403, 410, 422 (length/abuse) | **`clientMessageId` unique per sender** |
| Activities | local runs incl. partner answers | `POST run` → `{runId, status}`; `POST answer` → `{status}`; reveal returns both answers **only after both locked** | sealed answers | High (answer integrity) | — | — | — | 409 already answered; 425 not ready to reveal | `clientCommandId` |
| Moments | local | `GET /v1/duos/{id}/moments?cursor` | — | High (private) | Cursor | createdAt desc | — | 403 | GET |
| Confessions | list/post | cursor list; post returns a moderation status | status (`visible`/`pending`/`removed`), author flag `mine` | Medium (author identity **SYSTEM ONLY**) | Cursor | newest / (loved) | `mine` | 422 (identifying content), 429 | `Idempotency-Key` |
| Reports | none | `POST /v1/reports {subjectType, subjectId, reason, detail}` → `{id}` | — | High (reporter never revealed) | — | — | — | 409 duplicate (returns existing) | per reporter+subject |
| Blocks | local | `POST /v1/blocks`, `DELETE /v1/blocks/{id}`, `GET /v1/blocks` | — | High | Cursor | — | — | idempotent | idempotent |
| Plans / billing | local `choosePlan` | `GET /v1/plans`; `POST /v1/payments/checkout {planId}` → Razorpay ids; `POST /v1/payments/verify`; entitlement from server only | provider ids, status, period end | **High** (payment trust) | — | — | — | `payment_failed`, `signature_invalid` | **Idempotency-Key**; webhook event-id dedupe |
| Settings | local | `GET/PATCH /v1/me/settings` | version | Medium | — | — | — | 422 | PATCH idempotent |
| Notifications | none | `GET /v1/notifications?cursor`, `POST /read` | — | Medium | Cursor | newest | unread | standard | idempotent |

**Fields that must never be returned to normal users** (enforced by DTO allow-lists and contract tests):
- `likesUser` or any "who likes whom", except the recipient's own "likes received";
- other users' DOB, email, red flags, custom red flag and settings;
- liveness session data, confidence and reference or audit images;
- ranking and relevance scores;
- reporter identities and report details;
- block relationships (a blocked user must not learn they were blocked beyond "not available");
- confession author ids;
- the other member's sealed activity answers before reveal;
- payment provider secrets or signatures;
- internal moderation labels and admin notes;
- raw S3 keys for private objects.

## 4. Can the existing interfaces be preserved? (brief §28 verdict)

| Verdict | Interfaces |
|---|---|
| **Preserve** (swap implementation only) | `UsernameService`, `DuoSync`, `MusicService`/`MusicPlayer` (provider-neutral), `ConfessionService` (small changes) |
| **Evolve** (same role, async/paged/typed errors) | `ProfileRepository`, `PhotoStore` → `MediaService`, `OtpService` → session service, `CollegeVerificationService` (hint only), `MovieService` (split metadata and playback) |
| **Redesign** (the contract is fundamentally prototype-shaped) | `AuthService` (snapshot restore), `LivenessService` (provider owns the camera), `GoogleAuthService` (credential exchange) |
| **Delete** | `DuoPartnerService` (+ `partnerScripts`, scheduler), `latency.ts` |
| **Add** | The 12 client services in §2.1 + `ApiClient` + realtime connection state |

The frontend does **not** need a rewrite. The screens are mostly presentational over `useApp()` and the service instances. The migration cost sits in `AppProvider.tsx` (1,015 lines) and in making every screen handle async states, which it currently never has to (see [02](02_PAGE_AND_ROUTE_COVERAGE.md) §8).
