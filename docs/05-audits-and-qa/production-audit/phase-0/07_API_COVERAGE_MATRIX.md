# 07 · API Coverage Matrix

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **CURRENT: zero API calls exist.** Everything in §3 onward is **TARGET / PROPOSED**. Writing an endpoint here does not mean it exists.

## 1. Existing API calls (brief §31, first table)

| METHOD | URL | REQUEST | RESPONSE | AUTH | ERRORS | CALLER | STATUS |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | **None found** |

Evidence (VERIFIED):
- **No network code:** 0 matches for `fetch(`, `XMLHttpRequest`, `axios`, `WebSocket`, `EventSource`, `navigator.sendBeacon` in `frontend/src`.
- **No HTTP/socket client packages:** none in `package.json`.
- **No API base URL or env var:** 0 uses of `import.meta.env`.

The only network requests the app makes are for:
- static assets (JS/CSS chunks, self-hosted fonts);
- third-party **images** from `i.pravatar.cc` and `picsum.photos` (`data/demoPhotos.ts:5-7`).

## 2. The de-facto API surface: `AppContextValue` commands → required API

`state/app-context.ts` defines 53 commands (VERIFIED). Each one below is mapped to domain behaviour. Commands that are purely presentational **do not** get an endpoint (the brief's "do not create endpoints for every button").

| Command (CURRENT) | Domain behaviour | TARGET endpoint(s) / channel | Notes |
|---|---|---|---|
| `beginVerifiedSignup(email)` | Open the account after email proof | A2 (`/auth/email/verify` returns `isNewUser`) | Account creation is a side effect of verification |
| `logInWithVerifiedEmail(email)` | Restore the account | A2 + U1 | No snapshot restore; the server is the system of record |
| `logOut()` | End the session | A6 | Also clears the client cache |
| `completeOnboarding(user)` | Create the profile | PR3 (idempotent) | Includes private red flags (owner-only storage) |
| `updateCurrentUser(patch)` | Edit the profile | PR4 (`If-Match`) | Photos via M1–M4 |
| `updateSettings(patch)` | Settings | U2 | |
| `choosePlan(planId)` | Purchase or switch plan | PY3 → Razorpay → PY4 / PY5 | Never sets the entitlement directly |
| `resetDemo()`, `resetDiscoveryDemo()` | Developer resets | **none** (remove from production) | M-37 |
| `updatePreferences(patch)` | Discovery preferences | D2 | |
| `likeProfile(profile)` | Like (+ match) | L1 | Idempotency key |
| `passProfile(profile)` | Pass | D3 | |
| `undoPass()` | Undo last pass | D4 | |
| `hideProfile(id)` | Hide after reporting | R1 (hides for the reporter) | No separate endpoint |
| `blockProfile(id)` / `unblockProfile(id)` | Block / unblock | B1 / B2 | |
| `markDuoSeen(duoId)` / `markMomentsSeen(duoId)` | Per-member seen markers | DU2 | Debounced |
| `setDuoMuted(duoId, muted)` | Mute | DU3 | |
| `unmatch(duoId)` | End the Duo | MA2 | |
| `sendMessage(duoId, text)` / `retryMessage` | Send (idempotent) | MS2 (+ socket `message:new`) | Retry reuses `clientMessageId` |
| `setStarter(duoId, starter)` | Choose a suggested opener | **client-only** | UI state |
| `reactToMessage(duoId, id, emoji)` | Message reaction | MS3 | |
| `startChoiceGame`, `startTwoTruths`, `startGuessMe` | Start or resume a run | AC1 | Returns an existing open run if any |
| `answerChoiceGame`, `guessTwoTruths`, `answerGuessMe`, `lockOurQuestion`, `lockCampusMemory`, `lockHangout`, `lockBingo`, `lockSongSwap` | Seal an answer | AC2 | One endpoint; payload per kind (discriminated union) |
| `revealRun(duoId, runId)` | Reveal both answers | AC3 | 425 until both are sealed |
| `savePlan(duoId, runId)` | Save the first-hangout plan | AC4 | |
| `pickMovie(duoId, optionIds, mine)` | "What should we watch?" round | AC2 (`movie_pick` payload) | |
| `chooseMovie(duoId, runId, movieId, together)` / `clearMovie(duoId)` | Settle / clear the film | DU10 | |
| `enterRoom(duoId, room)` / `leaveRoom` | Presence in a room | socket `room:enter` / `room:leave` (no REST) | Ephemeral (Redis) |
| `playQueueItem`, `mediaChanged(…playing…)` | Shared play/pause | socket `media:command` → server `media:state`; DU8 as the REST fallback | Server stamps authoritative time |
| `addToQueue(duoId, trackId)` | Queue | DU6 | |
| `reactToTrack(duoId, trackId, emoji)` | Track reaction (moment when both react) | DU7 | |
| `saveMusicPosition` / `saveMoviePosition` | Resume position | DU8 (throttled) | |
| `setSubtitles(duoId, on)` | Movie setting | DU8 | |
| `discussScene(duoId, movieId)` | "That scene…" moment | DU11 | |
| `sendInvitation(duoId, room, activity)` / `respondToInvitation` | Invitations | DU4 / DU5 (+ socket) | |
| `setFlag(flag)` | Intro/welcome seen flags | client-only (or U2 if synced) | |

## 3. Required production API catalogue (TARGET)

Common rules for every endpoint:

- **Base and contract:** base path `/v1`. JSON only. OpenAPI 3.1 is the contract, and client types are generated from it.
- **Auth:**
  - Every endpoint except those marked *public* requires a valid session: an httpOnly `Secure` `SameSite=Lax` cookie holding the access token.
  - Alternative: bearer tokens. See [10](10_AUTH_AND_VERIFICATION_AUDIT.md) §5 for the trade-off.
  - The server resolves `userId` from the token. **Never** take user ids for "me" from the request body.
- **Authorization:** each module applies domain checks.
  - Duo endpoints check Duo membership and active status.
  - Profile endpoints check blocks in both directions and eligibility.
- **Errors:** RFC 9457 `application/problem+json` with a stable `code` (§4).
- **Idempotency:** all non-naturally-idempotent writes accept `Idempotency-Key`. Keys are stored for 24 h per user.
- **Pagination:** opaque `cursor` + `limit`, returning `{ items, nextCursor }`.
- **Rate limits:** per user and per IP at the edge (WAF) and in the app (Redis token bucket). Limits are listed where they matter.

### 3.1 `/v1/auth` (module `auth`)

| ID | Method + path | Behaviour | Request | Response | Errors | Idempotency | Rate limit |
|---|---|---|---|---|---|---|---|
| A1 | `POST /v1/auth/email/start` *(public)* | Validate the domain against the `CollegeDomain` allow-list, then start Cognito passwordless `EMAIL_OTP` (sign-up or sign-in) | `{ email }` | `{ challengeId, expiresAt, resendAvailableAt }` (same response whether or not an account exists) | `domain_not_allowed`, `rate_limited` | — | e.g. 3/10 min per email, 20/h per IP |
| A2 | `POST /v1/auth/email/verify` *(public)* | Answer the challenge. On success: create or load the `User`, record `Verification(college_email)`, set session cookies | `{ challengeId, code }` | `{ user: {id,email,collegeId,status}, isNewUser, onboardingState, verification }` | `code_invalid`, `code_expired`, `too_many_attempts` | single-use challenge | per challenge (attempt cap) |
| A3 | `POST /v1/auth/email/resend` *(public)* | Resend within the cooldown rules | `{ challengeId }` | `{ expiresAt, resendAvailableAt }` | `too_soon`, `rate_limited` | — | cooldown (24 s today) |
| A4 | `POST /v1/auth/google` *(public)* | Exchange a Google credential (Cognito federation or GIS ID token); verify `aud`/`iss`/`exp`/signature, `email_verified`, `hd` ∈ allow-list | `{ credential, nonce }` | same as A2 | `hd_not_allowed`, `email_unverified`, `token_invalid` | nonce single-use | per IP |
| A5 | `POST /v1/auth/refresh` | Rotate tokens | cookie | 204 | `session_expired` | — | — |
| A6 | `POST /v1/auth/logout` | Revoke the refresh token (Cognito `RevokeToken` / `GlobalSignOut`), clear cookies | — | 204 | — | idempotent | — |
| A7 | `GET /v1/auth/session` | Is there a session? (cheap bootstrap) | — | `{ authenticated, user? }` | — | GET | — |

### 3.2 `/v1/me`: users, settings, privacy (module `users`)

| ID | Method + path | Behaviour | Response / notes | Errors |
|---|---|---|---|---|
| U1 | `GET /v1/me` | Bootstrap: account, onboarding state, verification, entitlement summary, quota, unread counts | Replaces `loadAppState` | 401 |
| U2 | `GET` / `PATCH /v1/me/settings` | Notifications, incognito, read receipts, appearance, UI flags | `version` | 422 |
| U3 | `DELETE /v1/me` | Request account deletion (grace period, then erasure job) | 202 `{ scheduledFor }` | — |
| U4 | `POST /v1/me/data-export` | DPDP access request (async export) | 202 `{ requestId }` | 429 |
| U5 | `GET` / `POST /v1/me/consents` | Record notice version and purpose consents | — | — |

### 3.3 `/v1/colleges`, `/v1/verification` (modules `colleges`, `verification`)

| ID | Method + path | Behaviour | Response | Errors |
|---|---|---|---|---|
| C1 | `GET /v1/colleges` *(public)* | Supported colleges and domains (UX hint only) | `[{ id, name, city, domains[] }]` | — |
| V1 | `GET /v1/verification/status` | Email / Google / liveness states | `{ email, liveness, badge }` | 401 |
| V2 | `POST /v1/verification/liveness/sessions` | Backend `CreateFaceLivenessSession` (region per [09](09_EXTERNAL_INTEGRATION_MATRIX.md)) | `{ sessionId, region, expiresAt }` | `too_many_attempts` |
| V3 | `POST /v1/verification/liveness/sessions/{id}/result` | Backend `GetFaceLivenessSessionResults`; apply the confidence threshold; store the decision | `{ status: passed \| failed \| retry, attemptsLeft }` | `session_expired`, 409 already decided |

### 3.4 Profiles and usernames (module `profiles`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| PR1 | `GET /v1/usernames/{handle}/availability` | Advisory availability | `{ available, reason? }`; rate-limited |
| PR2 | `GET /v1/usernames/suggestions?name=` | Suggestions | — |
| PR3 | `PUT /v1/me/profile` | **Onboarding submit**: validates every step rule (BR-09…BR-19) and requires verified email + liveness; claims the username; stores red flags privately; sets `onboardingCompletedAt` | Idempotent (`PUT`); 409 `username_taken`; 403 `verification_required`; 422 per-field |
| PR4 | `PATCH /v1/me/profile` | Edit | `If-Match: version`; DOB immutable; college from membership |
| PR5 | `GET /v1/me/profile` | Owner's `PrivateProfile` | owner only |
| PR6 | `GET /v1/profiles/{profileId}` | `PublicProfile` of an eligible user | 404 if blocked either way, not discoverable, or suspended |

### 3.5 Media (module `media`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| M1 | `POST /v1/media/uploads` | Presigned S3 `POST` policy (content-type allow-list, `content-length-range`, key prefix per user) | `{ uploadId, url, fields, expiresAt }` |
| M2 | `POST /v1/media/uploads/{uploadId}/complete` | Verify object exists → queue processing (decode, strip EXIF, resize variants, moderation) | 202 `{ mediaId, status: "processing" }` |
| M3 | `PUT /v1/me/profile/photos` | Set order and main photo (2–6 approved/processing ids) | 422 on count |
| M4 | `DELETE /v1/me/profile/photos/{mediaId}` | Remove | 409 if it would drop below 2 (product rule) |

### 3.6 Discovery, likes, matches (modules `discovery`, `matching`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| D1 | `GET /v1/discovery/feed?cursor=&limit=` | Eligible candidates in hidden-relevance order, with display signals | Never returns scores, `likesUser`, or private fields |
| D2 | `GET` / `PUT /v1/me/discovery-preferences` | "Show me" + filters | — |
| D3 | `POST /v1/discovery/passes` | `{ profileId }` | Idempotent per pair |
| D4 | `DELETE /v1/discovery/passes/last` | Undo the most recent pass (within a window) | 409 `nothing_to_undo` |
| L1 | `POST /v1/likes` | `{ profileId }` → `{ outcome: liked\|matched\|no_likes, quota, duoId? }`. Single transaction: like + quota + mutual check + Duo | **Idempotency-Key required**; 403 unavailable/blocked |
| L2 | `GET /v1/likes/received?cursor=` | People who like you (pending only) | "Show me" applies |
| L3 | `GET /v1/me/like-quota` | `{ remaining, allowance, resetsAt, planId }` | Also embedded in U1 |
| MA1 | `GET /v1/matches?section=new\|active\|conversations\|past&cursor=` | Match list with last message and unread counts | Mirrors `lib/duo.ts` `matchSections` |
| MA2 | `POST /v1/matches/{duoId}/unmatch` | End for both; content removal per policy; socket `duo:ended` | Idempotent |

### 3.7 Duos, messages, activities, moments (modules `duos`, `messaging`, `activities`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| DU1 | `GET /v1/duos/{duoId}` | Snapshot: partner public profile, member state, room states, pending invitations, recent moments, runs summary, unread, `version` | 403 non-member; 410 ended |
| DU2 | `POST /v1/duos/{duoId}/seen` | `{ lastSeenAt?, momentsSeenAt? }` | Debounced |
| DU3 | `PATCH /v1/duos/{duoId}/member-settings` | `{ muted }` | — |
| DU4 | `POST /v1/duos/{duoId}/invitations` | `{ room, activity? }`; 24 h expiry | 409 duplicate pending |
| DU5 | `POST /v1/duos/{duoId}/invitations/{id}/response` | `{ accept }` | 410 expired |
| DU6 | `GET` / `POST /v1/duos/{duoId}/music/queue` | Queue list / add `{ trackId }` | Depends on the provider decision |
| DU7 | `PUT /v1/duos/{duoId}/music/reactions/{trackId}` | `{ emoji \| null }`; creates the "song loved" moment when both react | — |
| DU8 | `PUT /v1/duos/{duoId}/media/{music\|movie}/state` | Position, subtitles, current item (throttled; the socket carries live play/pause) | `version` |
| DU9 | (folded into AC2 `movie_pick`) | — | — |
| DU10 | `PUT /v1/duos/{duoId}/movie/selection` | `{ movieId \| null, runId?, together }` | — |
| DU11 | `POST /v1/duos/{duoId}/movie/scene-reactions` | "That scene…" reaction; moment when both react | — |
| MS1 | `GET /v1/duos/{duoId}/messages?before=&limit=` | Paged by `seq` | — |
| MS2 | `POST /v1/duos/{duoId}/messages` | `{ clientMessageId, text }` → Message `{id, seq, status}` | **Unique `clientMessageId`**; 403 if blocked/ended; length and abuse checks |
| MS3 | `PUT /v1/duos/{duoId}/messages/{messageId}/reaction` | `{ emoji \| null }` (≤ 1 per person) | — |
| MS4 | `POST /v1/duos/{duoId}/messages/read` | `{ upToSeq }`; emits a read receipt only if the reader's setting allows | — |
| AC1 | `POST /v1/duos/{duoId}/activity-runs` | `{ kind }` → run (resumes an open run) | Server picks question ids from the content package |
| AC2 | `POST /v1/duos/{duoId}/activity-runs/{runId}/answers` | `{ clientCommandId, roundKey?, payload }` (discriminated by kind): choice, text, hangout picks, bingo marks, song id, movie pick, guess, **two-truths statements + lie index** (authored by the real partner) | Sealed; 409 already answered |
| AC3 | `POST /v1/duos/{duoId}/activity-runs/{runId}/reveal` | Returns both answers once both are sealed; creates the moment (BR-44/45) | 425 `not_ready` |
| AC4 | `POST /v1/duos/{duoId}/activity-runs/{runId}/save-plan` | First-hangout plan | — |
| AC5 | `GET /v1/duos/{duoId}/activity-runs?kind=&status=` | Runs (viewer-relative shape computed server-side; sealed answers omitted) | — |
| MO1 | `GET /v1/duos/{duoId}/moments?cursor=` | Timeline | — |
| MO2 | `GET /v1/duos/{duoId}/moments/{momentId}` | Detail | — |

### 3.8 Confessions, safety (modules `confessions`, `moderation`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| CF1 | `GET /v1/confessions?cursor=&sort=new\|mine` | Wall for the viewer's college, minus what they reported | Author id never returned; `mine` flag computed |
| CF2 | `POST /v1/confessions` | `{ text }`; server re-validates BR-49 → `pending`/`visible` | `Idempotency-Key`; per-user rate limit |
| CF3 | `DELETE /v1/confessions/{id}` | Author only | 403 otherwise |
| CF4 | `PUT` / `DELETE /v1/confessions/{id}/love` | Toggle | Idempotent |
| R1 | `POST /v1/reports` | `{ subjectType: profile\|message\|confession\|duo, subjectId, reason, detail? }`; hides the subject for the reporter; creates or updates a case | Dedupe per reporter+subject |
| B1 | `POST /v1/blocks` | `{ profileId }`; ends any Duo; evicts socket rooms | Idempotent |
| B2 | `DELETE /v1/blocks/{profileId}` | Unblock (BR-31 semantics) | Idempotent |
| B3 | `GET /v1/blocks` | Blocked list | — |

### 3.9 Notifications (module `notifications`)

| ID | Method + path | Behaviour |
|---|---|---|
| N1 | `GET /v1/notifications?cursor=&unread=` | In-app feed |
| N2 | `POST /v1/notifications/read` | `{ ids } \| { upTo }` |
| N3 | `POST` / `DELETE /v1/push-subscriptions` | Web push endpoints (P2) |

### 3.10 Payments and entitlements (module `payments`)

| ID | Method + path | Behaviour | Notes |
|---|---|---|---|
| PY1 | `GET /v1/plans` *(public)* | Prices, periods, allowances | Replaces `config/plans.ts` as the authority |
| PY2 | `GET /v1/me/entitlements` | Effective plan, validity, renewal state | — |
| PY3 | `POST /v1/payments/checkout` | `{ planId }` → Razorpay `subscription_id` (recurring) or `order_id` (one-off), plus the public key id | `Idempotency-Key` |
| PY4 | `POST /v1/payments/verify` | Verify the Checkout signature: HMAC-SHA256 with the key secret over `order_id\|payment_id` for orders (VERIFIED in Razorpay docs), or `payment_id\|subscription_id` for subscriptions (PARTIALLY VERIFIED; confirm against the subscription integration guide); **entitlement is granted by webhook or verified state, never by the client** | 400 `signature_invalid` |
| PY5 | `POST /v1/payments/webhooks/razorpay` *(provider)* | Verify `X-Razorpay-Signature` over the **raw body** with the webhook secret; dedupe by event id; update Subscription / Payment / Entitlement | No user auth; IP allow-list optional |
| PY6 | `POST /v1/me/subscription/cancel` | Cancel at period end | — |

### 3.11 Admin (module `admin`, separate auth realm, RBAC, every call audited)

| ID | Method + path | Behaviour |
|---|---|---|
| AD1 | `GET /v1/admin/cases?status=&priority=` | Moderation queue |
| AD2 | `POST /v1/admin/cases/{id}/actions` | dismiss / warn / remove content / suspend / ban / restore |
| AD3 | `GET /v1/admin/users/{id}` | User summary (no message content unless attached to a case) |
| AD4 | `POST /v1/admin/users/{id}/restrictions` | Suspend / ban / lift |
| AD5 | `GET /v1/admin/audit-log` | Audit trail |
| AD6 | `POST /v1/admin/content/{type}/{id}/remove` | Remove a photo, confession or message |
| AD7 | `POST /v1/admin/users/{id}/entitlements` | Grants / refunds support |
| AD8 | `GET` / `PUT /v1/admin/colleges/...` | College and domain management |

### 3.12 Health (module `health`)

| ID | Method + path | Behaviour |
|---|---|---|
| H1 | `GET /health/live` | Process liveness |
| H2 | `GET /health/ready` | DB, Redis and queue reachability (for the load balancer) |

**Total TARGET REST endpoint ids: 83** (several ids cover a GET + PUT/PATCH/DELETE pair on one path), plus the realtime channel ([08](08_REALTIME_COVERAGE.md)).

## 4. Error contract (TARGET)

```json
{
  "type": "https://api.campuscrush.example/problems/no-likes",
  "title": "No likes left",
  "status": 403,
  "code": "no_likes",
  "detail": "Your likes refill on 2026-10-01.",
  "retryAfter": null,
  "fields": null,
  "requestId": "01J…"
}
```

- `code` is the stable machine value the UI maps to copy.
- `fields` carries per-field validation errors (`{ "username": "taken" }`).
- `requestId` is propagated from the `X-Request-Id` / trace id.

Frontend states required per code: **unauthorized (401 → re-auth)**, **forbidden (403 → "not available")**, **gone (410 → Duo ended)**, **conflict (409)**, **validation (422)**, **rate limited (429 → retry-after)**, **server (5xx → retry with backoff)**, **network / offline → queued retry**. None exist today ([02](02_PAGE_AND_ROUTE_COVERAGE.md) §8).

## 5. Deliberately not created (brief: "do not blindly create endpoints")

| Not built | Why |
|---|---|
| People search, directory, "Explore", nearby lists | Discover must remain the only people-discovery mechanism (BR-38) |
| Any endpoint returning compatibility / relevance scores, streaks or levels | Product rule (BR-39) |
| `GET /users/{id}/red-flags` or red flags in any non-owner response | Privacy rule (BR-16) |
| `POST /entitlements` from the client | Payment trust: entitlements come only from verified payments or admin |
| Client-supplied `userId` for "me" operations | IDOR prevention |
| Endpoints for `setStarter`, `setFlag`, reset tools | Client-only or removed |
| Confession → profile link | Product rule (a handle never links to a profile) |
