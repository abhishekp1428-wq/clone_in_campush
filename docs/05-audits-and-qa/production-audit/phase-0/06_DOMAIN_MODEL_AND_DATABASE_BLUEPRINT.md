# 06 · Domain Model and Database Blueprint

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **CURRENT: no database exists** (VERIFIED). Everything below the "Derivation" section is **TARGET / PROPOSED**. It is derived from the frontend types (`src/types/*.ts`) and rules (`src/state/**`, `src/lib/**`), not from the brief's example list.
> Suggested engine: PostgreSQL 16+ with Prisma (evaluated in [20](20_PRODUCTION_BACKEND_ROADMAP.md) §2).

## 1. Derivation: from the prototype's model to entities

| Prototype concept (CURRENT, VERIFIED) | Where | TARGET entity / decision | Difference from the brief's example list, and why |
|---|---|---|---|
| Verified college email (string) + `COLLEGE_EMAIL_DOMAIN` | `config/campus.ts`, `AppProvider.accountEmail` | `User.email`, `College`, `CollegeDomain`, `Verification(kind=college_email)` | `CollegeMembership` is folded into `User.collegeId` + a verification row: a student belongs to exactly one college in this product |
| Account (`AccountSummary`) | `types/user.ts:64-76` | `User` + `AuthIdentity` | The `progress: unknown` snapshot is **not** modelled; every piece of state gets a proper table |
| `UserProfile` | `types/user.ts:8-50` | `Profile` (public fields), `PrivateRedFlag` (private), `ProfilePrompt`, `ProfileSelection`, `ProfilePhoto` | Split so private fields can't leak through a join |
| Interests / vibes / rhythms / hangouts (option labels + "Add your own") | `config/onboarding.ts`, `useCustomOptions` | **One** `ProfileSelection(category, optionId?, customText?, position)` table; option lists stay as versioned **constants** | The brief's `Interest`, `Vibe`, `CampusRhythm`, `HangoutPreference` + join tables would be 8 tables for static lists. Not needed unless editors must change options without a deploy |
| Intent (`IntentId` or custom) | `types/onboarding.ts` | `Profile.intentId` + `Profile.intentCustom` | `Intent` / `ProfileIntent` unnecessary: exactly one per profile |
| Red flags (1–5 ids + custom text), private | `types/user.ts:37-39` | `PrivateRedFlag` (owner-only) | Kept separate on purpose (privacy by construction) |
| Photos (`string[]`, first is main) | `types/user.ts:42-43`, `LocalPhotoStore` | `MediaAsset` + `ProfilePhoto(position)` | — |
| Liked / passed / blocked id lists; `lastPass` | `state/social.ts:43-52` | `Like`, `Pass` (with `undoneAt`), `Block` | — |
| `likeQuota {remaining, periodStart}` | `types/plan.ts` | `QuotaPeriod` | Server-authoritative counter |
| Plan id | `persistence.ts` | `Plan` (constants/DB), `Subscription`, `Payment`, `Entitlement`, `WebhookEvent` | — |
| `Duo` (created at match time; id `duo-${profileId}`) | `types/duo.ts:347-380`, `state/duo/model.ts` | **`Duo` = the match**, plus `DuoMember` (2 rows) | The repo creates the Duo atomically with the match; separate `Match` and `Duo` tables would always be 1:1. "Past matches" = `Duo.status = ended` |
| Per-viewer Duo fields (`lastSeenAt`, `momentsSeenAt`, `muted`, `roomVisits`) | same | `DuoMember` | Viewer-relative data needs a per-member row |
| `messages[]` (+ reactions, one per person) | `types/duo.ts:58-81` | `DuoMessage`, `MessageReaction` | — |
| Activity runs (10 kinds, viewer-relative `mine`/`theirs`) | `types/duo.ts:113-237` | `ActivityRun` + `ActivityAnswer(runId, userId)` | Answers are stored **per user**, never as "theirs". The viewer-relative shape is computed per request |
| `SharedMoment` (one per source `runId`) | `types/duo.ts:245-254` | `SharedMoment` (unique per Duo + source) | — |
| `DuoInvitation` (24 h TTL) | `types/duo.ts:299-313`, `state/duo/rooms.ts` | `DuoInvitation` | — |
| `DuoMusicState` / `DuoMovieState` | `types/duo.ts:260-295` | `MusicQueueItem`, `TrackReaction`, `DuoMediaState` | `DuoRoom` is **not** an entity: the 7 rooms are fixed configuration (`config/rooms.ts`) |
| Presence (`DuoPresence`, simulated) | `types/duo.ts:317-324`, `lib/duo.ts:274` | **Redis** (ephemeral), not Postgres | The brief's `DuoSession` becomes a presence key with TTL |
| `DuoEvent` (11 events) | `types/duoEvents.ts` | `OutboxEvent` (transactional outbox for realtime + notifications); optional `DuoEventLog` for resync/audit | Not a user-facing entity |
| Confessions (posts, loves, hidden) | `LocalConfessionService` | `Confession`, `ConfessionLove`, `Report` | — |
| Report (discarded today) | `SafetyFlows`, confessions | `Report`, `ModerationCase`, `ModerationAction` | — |
| Settings | `types/preferences.ts:35-38` | `UserSettings` | — |
| Discovery preferences | `social.preferences` | `DiscoveryPreference` | — |
| Nothing (missing) | — | `Notification`, `PushSubscription`, `Consent`, `DataRequest`, `AuditLog`, `AdminUser`/roles, `IdempotencyKey` | Required for production and compliance |

## 2. Entity-relationship diagram (PROPOSED)

```mermaid
erDiagram
    COLLEGE ||--o{ COLLEGE_DOMAIN : "allows"
    COLLEGE ||--o{ USER : "enrols"
    USER ||--o{ AUTH_IDENTITY : "signs in with"
    USER ||--o{ VERIFICATION : "proves"
    USER ||--o| PROFILE : "has"
    USER ||--o| USER_SETTINGS : "has"
    USER ||--o| DISCOVERY_PREFERENCE : "has"
    USER ||--o{ CONSENT : "gives"
    USER ||--o{ DATA_REQUEST : "files"
    PROFILE ||--o{ PROFILE_PROMPT : "answers"
    PROFILE ||--o{ PROFILE_SELECTION : "chooses"
    PROFILE ||--o{ PROFILE_PHOTO : "shows"
    USER ||--o{ PRIVATE_RED_FLAG : "keeps private"
    MEDIA_ASSET ||--o| PROFILE_PHOTO : "backs"
    USER ||--o{ MEDIA_ASSET : "uploads"
    USER ||--o{ LIKE : "sends"
    USER ||--o{ PASS : "passes"
    USER ||--o{ BLOCK : "blocks"
    USER ||--o{ QUOTA_PERIOD : "spends"
    DUO ||--|{ DUO_MEMBER : "has exactly 2"
    USER ||--o{ DUO_MEMBER : "is"
    DUO ||--o{ DUO_MESSAGE : "contains"
    DUO_MESSAGE ||--o{ MESSAGE_REACTION : "gets"
    DUO ||--o{ ACTIVITY_RUN : "plays"
    ACTIVITY_RUN ||--o{ ACTIVITY_ANSWER : "sealed per member"
    DUO ||--o{ SHARED_MOMENT : "keeps"
    DUO ||--o{ DUO_INVITATION : "sends"
    DUO ||--o{ MUSIC_QUEUE_ITEM : "queues"
    DUO ||--o{ TRACK_REACTION : "reacts"
    DUO ||--o| DUO_MEDIA_STATE : "plays"
    USER ||--o{ CONFESSION : "writes (author hidden)"
    CONFESSION ||--o{ CONFESSION_LOVE : "gets"
    USER ||--o{ REPORT : "files"
    REPORT }o--o| MODERATION_CASE : "grouped into"
    MODERATION_CASE ||--o{ MODERATION_ACTION : "resolved by"
    USER ||--o{ NOTIFICATION : "receives"
    PLAN ||--o{ SUBSCRIPTION : "sold as"
    USER ||--o{ SUBSCRIPTION : "holds"
    SUBSCRIPTION ||--o{ PAYMENT : "charged by"
    USER ||--o{ ENTITLEMENT : "is granted"
    USER ||--o{ AUDIT_LOG : "acts in"
```

## 3. Entity catalogue (PROPOSED)

Conventions:
- **Keys:** primary keys are UUIDv7 (time-ordered); `citext` for email and username.
- **Timestamps:** every table has `created_at`; mutable tables add `updated_at`.
- **Soft delete:** `deleted_at`, where noted.
- **Versioning:** a `version int` column gives optimistic concurrency where noted.

| Entity | Purpose | PK | FKs | Uniqueness | Indexes | Lifecycle | Soft delete | Privacy | Versioning | Audit |
|---|---|---|---|---|---|---|---|---|---|---|
| **College** | Tenant (MITS Gwalior today) | id | — | name | — | admin-managed | archive flag | PUBLIC | — | yes (admin changes) |
| **CollegeDomain** | Email-domain allow-list per college | id | collegeId | domain (lower) | domain | admin-managed; `active` flag | no | PUBLIC (domain list is a UX hint) | — | yes |
| **User** | Account | id | collegeId | email (citext), cognitoSub | status, collegeId | created at first verified sign-in → active → suspended/banned → deletion_requested → deleted | **yes** (then hard purge after the retention window) | email PRIVATE | — | yes (status changes) |
| **AuthIdentity** | Linked login methods | id | userId | (provider, providerSubject) | userId | linked / unlinked | no | SYSTEM ONLY (`hd`, sub) | — | yes |
| **Verification** | College-email, Google-`hd` and liveness checks | id | userId | (userId, kind, providerRef) | (userId, kind, status) | pending → passed / failed / expired | no | **SYSTEM ONLY**; liveness confidence and audit-image keys **ADMIN ONLY** | — | yes |
| **Consent** | DPDP notice acceptance per purpose | id | userId | (userId, purpose, noticeVersion) | userId | granted → withdrawn | no | PRIVATE | notice version | yes |
| **DataRequest** | Access / correction / erasure / nomination requests (90-day SLA) | id | userId | — | status, dueAt | open → completed / rejected | no | PRIVATE / ADMIN | — | yes |
| **UserSettings** | Notifications, incognito, read receipts, appearance, UI flags | userId | userId | — | — | 1:1 | no | PRIVATE | version | no |
| **Profile** | Public profile + onboarding completion | userId | userId, collegeId | username (citext) | collegeId + discoverability, (collegeId, year, program), intentId | draft → complete (`onboardingCompletedAt`) → paused (deactivated) → removed | yes | mostly PUBLIC; `birthDate` **SENSITIVE**; identity PUBLIC-by-choice | **version** (edits) | profile edits (field names only, not values) |
| **ProfilePrompt** | Two prompts (catalogue key or custom text) + answer | id | profileId | (profileId, position ∈ {1,2}) | profileId | replaced on edit | no | PUBLIC | via Profile.version | — |
| **ProfileSelection** | Interests (3–8), vibes (1–3), rhythms (1–3), hangouts (1–2) | id | profileId | (profileId, category, optionId) and (profileId, category, lower(customText)) | (category, optionId) for filters | replaced on edit | no | PUBLIC | via Profile.version | — |
| **PrivateRedFlag** | Red flags (1–5), owner-only | id | userId | (userId, redFlagId) | userId | replaced on edit | no | **PRIVATE**. Never joined into any public query. Custom text encrypted at the application level (TARGET) | — | access by anyone but the owner is audited |
| **MediaAsset** | Uploaded image (and liveness audit images, ADMIN ONLY) | id | ownerUserId | s3Key | (ownerUserId, status) | uploading → processing → approved / rejected → deleted | yes (+ S3 lifecycle) | approved profile photos PUBLIC via CDN; others PRIVATE | — | moderation decisions |
| **ProfilePhoto** | Ordered photos (2–6); position 0 = main | id | profileId, mediaAssetId | (profileId, position); mediaAssetId | profileId | reorder / remove | no | PUBLIC once approved | — | — |
| **DiscoveryPreference** | "Show me" + filter groups | userId | userId | — | — | 1:1 | no | PRIVATE | — | — |
| **Pass** | "Not now" on a profile | (fromUserId, toUserId) | both users | pair | (fromUserId, createdAt) | created → undone (`undoneAt`, last pass only) | undo marks it | PRIVATE / SYSTEM | — | — |
| **Like** | One like per pair and direction | id | fromUserId, toUserId | **(fromUserId, toUserId)** | (toUserId, createdAt) for "likes received"; (fromUserId) | created → consumed by match | no (retained for match history) | sender PRIVATE; visible to the recipient as "likes you" | — | — |
| **QuotaPeriod** | Likes allowance and usage per period | id | userId | (userId, periodStart) | (userId, periodEnd) | open → closed | no | PRIVATE | atomic `used` counter | — |
| **Duo** | The match and its private space | id | — | **(userLowId, userHighId)** | (userLowId), (userHighId), status | active → ended (unmatch) / ended_by_block | content wiped for members on end; retained under safety/legal hold if reported (policy) | **PRIVATE** to members | version (resync) | status changes |
| **DuoMember** | Per-member state | (duoId, userId) | duoId, userId | pair | userId + lastActivityAt | with the Duo | — | PRIVATE | — | — |
| **DuoMessage** | Conversation | id | duoId, senderUserId | (duoId, senderUserId, clientMessageId) | (duoId, seq) | sent → delivered → read; deleted | yes | **PRIVATE**; ADMIN access only via a report case | `seq bigint` per Duo | admin access audited |
| **MessageReaction** | ≤ 1 reaction per person per message (4 emoji) | (messageId, userId) | messageId, userId | pair | — | set / cleared | no | PRIVATE | — | — |
| **ActivityRun** | One play of an activity (10 kinds) | id | duoId, startedByUserId | one open run per (duoId, kind) where applicable | (duoId, kind, status) | inProgress → waitingForPartner → readyToReveal → completed | no | PRIVATE | version | — |
| **ActivityAnswer** | Sealed per-member answer (choices, text, picks, marks, guesses, statements + lie index) | (runId, userId, roundKey) | runId, userId | same | runId | locked → revealed | no | **SYSTEM ONLY until reveal**, then PRIVATE to members | — | — |
| **SharedMoment** | Something done together | id | duoId | (duoId, sourceKey) (e.g. `run:<id>`, `song:<trackId>`) | (duoId, createdAt) | created; deleted with Duo content | — | PRIVATE | — | — |
| **DuoInvitation** | Room/activity invitations (24 h expiry) | id | duoId, fromUserId | one pending per (duoId, fromUserId, room, activity) | (duoId, status), expiresAt | sent → accepted / declined / expired | no | PRIVATE | — | — |
| **MusicQueueItem** | Shared queue | id | duoId, addedByUserId | — | (duoId, position) | added → played → removed | no | PRIVATE | — | — |
| **TrackReaction** | Reactions to tracks | (duoId, trackId, userId) | duoId, userId | triple | — | set / cleared | no | PRIVATE | — | — |
| **DuoMediaState** | Music: current item, position. Movie: movieId, position, subtitles, sceneDiscussed | duoId | duoId | — | — | updated by commands | — | PRIVATE | **version** (last-writer rules) | — |
| **Confession** | Wall post shown as `@username` | id | authorUserId (**SYSTEM ONLY**), collegeId | idempotency key per author | (collegeId, createdAt), status | pending → visible → hidden / removed; deleted by author | yes | text PUBLIC; author id SYSTEM ONLY | — | moderation |
| **ConfessionLove** | Love toggle | (confessionId, userId) | both | pair | — | set / cleared | no | PRIVATE (counts public) | — | — |
| **Block** | Two-way invisibility | (blockerUserId, blockedUserId) | both | pair | (blockedUserId) | active → removed (unblock) | unblock sets `removedAt` | **PRIVATE** (never revealed to the blocked user) | — | yes |
| **Report** | Abuse reports (profiles, messages, confessions, Duos) | id | reporterUserId, subjectUserId | (reporterUserId, subjectType, subjectId) | status, priority, createdAt | open → triaged → actioned / dismissed | no | **ADMIN ONLY** (reporter never revealed) | — | yes |
| **ModerationCase** | Groups reports per subject | id | subjectUserId, assigneeAdminId | open case per subject | status | open → closed | no | ADMIN ONLY | — | yes |
| **ModerationAction** | warn / remove content / suspend / ban / restore | id | caseId, adminId, targetUserId | — | targetUserId | append-only | no | ADMIN ONLY | — | **append-only** |
| **Notification** | In-app feed items | id | userId | (userId, dedupeKey) | (userId, readAt, createdAt) | unread → read → expired | no | PRIVATE | — | — |
| **PushSubscription** (P2) | Web push endpoints | id | userId | endpoint | userId | active → revoked | no | SYSTEM ONLY | — | — |
| **Plan** | Free, Crush+ (weekly), Crush+ Monthly | id (`free`, `crush_plus_weekly`, `crush_plus_monthly`) | — | razorpayPlanId | — | admin/config | active flag | PUBLIC | price history | yes |
| **Subscription** | Razorpay subscription | id | userId, planId | providerSubscriptionId | (userId, status) | created → authenticated → active → halted / cancelled / completed | no | PRIVATE | — | yes |
| **Payment** | Each charge | id | userId, subscriptionId? | providerPaymentId; providerOrderId | (userId, createdAt) | created → captured / failed → refunded | no | **SENSITIVE** (no card data ever stored) | — | yes |
| **Entitlement** | Effective plan and window | id | userId, planId | (userId, validFrom) | (userId, validUntil) | derived from Subscription or admin grant | no | PRIVATE | — | yes |
| **WebhookEvent** | Razorpay event log for idempotency | id | — | (provider, eventId) | receivedAt | received → processed / failed | no | SYSTEM ONLY | — | yes |
| **AuditLog** | Security-relevant actions (auth, admin, privacy access, payments) | id | actor | — | (actorId, createdAt), (targetType, targetId) | append-only; retention per policy | no | ADMIN ONLY | — | — |
| **OutboxEvent** | Transactional outbox → realtime / notifications / email | id | — | — | (processedAt NULL, createdAt) | pending → dispatched | purge after dispatch | SYSTEM ONLY | — | — |
| **AdminUser / roles** | Back-office identities (or Cognito groups) | id | — | email | — | invited → active → revoked | no | ADMIN ONLY | — | yes |
| **IdempotencyKey** | Replay protection for write APIs (Redis TTL or table) | (userId, key) | userId | pair | expiresAt | TTL | — | SYSTEM ONLY | — | — |

**Uniqueness that closes prototype race conditions (VERIFIED gaps → TARGET constraints):**
- `Like(fromUserId, toUserId)`: duplicate likes.
- `Duo(userLowId, userHighId)`: duplicate matches and Duos.
- `DuoMessage(duoId, senderUserId, clientMessageId)`: duplicate messages on retry or reconnect.
- `SharedMoment(duoId, sourceKey)`: duplicate moments (mirrors `withMoment`'s one-per-source rule).
- `ActivityAnswer(runId, userId, roundKey)`: double answers.
- `WebhookEvent(provider, eventId)`: duplicate webhook processing.
- `Profile.username` (citext): handle collisions.
- `QuotaPeriod(userId, periodStart)` + conditional `UPDATE … WHERE used < allowance`: quota overspend.

## 4. Business rules audit (brief §34)

"Enforced where (CURRENT)" is always the browser, because no server exists. "Server must enforce?" is the TARGET requirement.

| ID | Business rule | Current location | Enforced where (CURRENT) | Server must enforce? | Status |
|---|---|---|---|---|---|
| BR-01 | Age 18–100 at onboarding | `lib/onboarding.ts` (`MIN_AGE`, `MAX_AGE`, `isStepComplete` dob) | client | **Yes** (and immutable DOB) | CLIENT-ONLY |
| BR-02 | Only the college's email domain can join | `config/campus.ts:28`, `DomainCollegeVerificationService.ts:17-19` | client | **Yes** (`CollegeDomain`) | CLIENT-ONLY, bypassable |
| BR-03 | Email ownership proven with a 6-digit code; 120 s lifetime; 24 s resend cooldown | `config/signup.ts`, `MockOtpService.ts` | client (mock) | **Yes** (Cognito + API throttles) | MOCKED |
| BR-04 | One account per email (normalised, lower-case) | `LocalAuthService.ts:43-44,59` | client | **Yes** (unique email) | CLIENT-ONLY |
| BR-05 | Passwordless: no passwords anywhere | AGENTS.md; `LoginScreen.tsx` | client | Yes (Cognito passwordless configuration) | DESIGN RULE |
| BR-06 | Human check required at sign-up | `SignUpScreen.tsx` (camera step) | client (mock) | **Yes** | MOCKED, bypassable |
| BR-07 | Onboarding requires verified email + human check | not implemented (`/onboarding` public) | **nowhere** | **Yes** | **MISSING** (probe) |
| BR-08 | One profile per user | implicit (single `currentUser`) | client | Yes (Profile PK = userId) | CLIENT-ONLY |
| BR-09 | Name ≥ 2 characters; username 3–20 with shape rules, unique, reserved words | `lib/onboarding.ts`, `lib/username.ts`, `LocalUsernameService.ts` | client | **Yes** | CLIENT-ONLY |
| BR-10 | Identity: 5 options or own words ≤ 40 | `config/onboarding.ts` | client | Yes | CLIENT-ONLY |
| BR-11 | College & course: college, program, year, semester, graduation year required | `lib/onboarding.ts` | client | Yes; **college must equal verified membership** | CLIENT-ONLY |
| BR-12 | City 2–40 characters (letters, space, `.'-`); campus location optional | `lib/onboarding.ts:67` | client | Yes | CLIENT-ONLY |
| BR-13 | Intent: one of 8 ids or own words ≤ 100 | `config/onboarding.ts`, `lib/intent.ts` | client | Yes | CLIENT-ONLY |
| BR-14 | Interests 3–8, vibes 1–3, rhythm 1–3, hangout 1–2 (own answers count; own answer ≤ 30) | `config/onboarding.ts` `MULTI_SELECT`, `LIMITS.customOption` | client | Yes | CLIENT-ONLY |
| BR-15 | Red flags 1–5 (a written one counts; ≤ 100 characters) | `RED_FLAG_LIMITS`, `lib/onboarding.ts:124-131` | client | Yes | CLIENT-ONLY |
| BR-16 | **Red flags are private: never shown to anyone but their owner** | AGENTS.md; `buildProfilePreview` excludes them | client (render) | **Yes** (storage, DTOs, logs, analytics) | CLIENT-ONLY; plaintext locally |
| BR-17 | Two prompts; answer 3–160; prompt 2 ≠ prompt 1; own prompt ≤ 70 | `lib/onboarding.ts`, `QuestionStep.tsx:215` | client | Yes | CLIENT-ONLY |
| BR-18 | 2–6 photos; first photo is the main photo | `PHOTO_LIMITS`, `types/user.ts:42` | client | Yes | CLIENT-ONLY |
| BR-19 | Bio 8–180 characters | `lib/onboarding.ts`, `LIMITS.bio` | client | Yes | CLIENT-ONLY |
| BR-20 | DOB, identity and red flags are not editable after onboarding | `pages/EditProfile.tsx` (no controls) | client | Yes for DOB; **product decision** for identity and red flags | UI-ONLY |
| BR-21 | Plans: Free 7 likes/week; Crush+ ₹29/week, 25/week; Crush+ Monthly ₹99/month, 100/"month" (30 days rolling) | `config/plans.ts`, `lib/likeQuota.ts` | client | **Yes** | CLIENT-ONLY, spoofable |
| BR-22 | Only likes spend quota; pass, browse and view are free | `config/plans.ts:4`, `lib/likeQuota.ts:1-2` | client | Yes | CLIENT-ONLY |
| BR-23 | At zero likes nothing changes (outcome `noLikes`) | `social.ts:135` | client | **Yes** (atomic) | CLIENT-ONLY |
| BR-24 | A repeat like of the same person spends nothing | `social.ts:134` | client | **Yes** (unique pair) | CLIENT-ONLY |
| BR-25 | **Only mutual likes become matches** | `social.ts:144` (via static `likesUser`) | client, fake data | **Yes** | MOCKED |
| BR-26 | One Duo per pair; a Duo is created at match time | `social.ts:146-148`, `duoIdFor` | client | **Yes** (unique pair, same transaction) | CLIENT-ONLY |
| BR-27 | Undo only the last action, and only if it was a pass | `social.ts:141-142,162-176` | client | Yes | CLIENT-ONLY |
| BR-28 | Liked, passed, blocked and matched profiles never reappear in Discover | `lib/discovery.ts:62` | client | **Yes** | CLIENT-ONLY |
| BR-29 | Reporting a profile hides it from the reporter's Discover (no undo) | `social.ts:178-185` | client | Yes | CLIENT-ONLY |
| BR-30 | **Blocked users cannot interact**: gone from discovery and matches; the Duo is removed | `social.ts:187-198` | client (one side only) | **Yes, both directions, every endpoint and socket** | CLIENT-ONLY |
| BR-31 | Unblock: they return as new; likes and passes forgotten; the old Duo stays gone | `social.ts:200-213` | client | Yes | CLIENT-ONLY |
| BR-32 | Unmatch ends the Duo for both; conversation, rooms and moments are lost | `social.ts:217-236` | client | **Yes** (+ retention policy for reported content) | CLIENT-ONLY |
| BR-33 | Duo requires a match; only active Duos open | `DuoLayout.tsx:52-54,97` | client | **Yes** (membership authorization) | CLIENT-ONLY |
| BR-34 | **Duo content is private to its two members** | AGENTS.md | client | **Yes** | CLIENT-ONLY |
| BR-35 | People who like you: pending likers only; "Show me" applies, filters don't | `lib/discovery.ts:45-58` | client, fake data | Yes | MOCKED |
| BR-36 | Discover filters: any-of within a group, AND across groups; "Show me" men/women/everyone | `lib/discovery.ts:17-43` | client | Yes | CLIENT-ONLY |
| BR-37 | Queue order = hidden relevance from shared signals + stable tiebreak; **no score ever shown** | `lib/discovery.ts:69-99`, AGENTS.md | client | Yes (never return the score) | CLIENT-ONLY |
| BR-38 | **Discover is the only people-discovery mechanism** (no Explore, search or directory; no Messages tab) | AGENTS.md; `AppShell` 4 tabs | client (UI) | **Yes: no people-search API** | DESIGN RULE |
| BR-39 | No compatibility scores, levels, streaks or rankings; never nag | AGENTS.md | client | Yes (API never exposes them) | DESIGN RULE |
| BR-40 | Everyone eligible is discoverable to everyone on campus (subject to "Show me" and blocks); incognito not implemented | `lib/discovery.ts` | client | Yes + product decision on two-way preferences and incognito | INFERRED |
| BR-41 | The viewer is excluded from their own deck | implicit (viewer never in `PROFILES`) | n/a | **Yes** | INFERRED |
| BR-42 | Messages: offline sends are `failed` and retryable; ≤ 1 reaction per person per message; 4 emoji | `social.ts:272-331`, `types/duo.ts:61-80` | client | Yes | CLIENT-ONLY |
| BR-43 | Activity lifecycle start → answer → waiting → ready to reveal → completed; reveal only after both answered | `state/duo/activities.ts`, `scheduler.ts` | client (simulated partner) | **Yes** | MOCKED |
| BR-44 | A shared moment only for something done together; one moment per source | `state/duo/model.ts` `withMoment`, `activities.ts`, `rooms.ts` | client | Yes | CLIENT-ONLY |
| BR-45 | Choice games keep a moment only if something matched or it is the first of its kind | `state/duo/activities.ts` | client | Yes | CLIENT-ONLY |
| BR-46 | A "song loved" moment when both react to a track; "that scene…" moment when both react | `state/duo/rooms.ts` | client | Yes | CLIENT-ONLY |
| BR-47 | Invitations expire after 24 h; statuses sent / pending / accepted / declined / expired | `state/duo/rooms.ts` (`INVITATION_TTL_MS`), `scheduler.ts` `expireInvitations` | client | Yes (expiry job) | CLIENT-ONLY |
| BR-48 | Media never starts without a tap; leaving the Duo stops playback | AGENTS.md; `DuoLayout.tsx:65-72` | client | No (client rule) | CLIENT RULE |
| BR-49 | Confessions: 10–280 characters; no @handles, emails or 10-digit phones; username shown, never a name; a handle never links to a profile | `lib/confessions.ts`, AGENTS.md | client | **Yes** (+ moderation) | CLIENT-ONLY |
| BR-50 | Posting a confession requires a username | `Confessions.tsx:72` | client | Yes | CLIENT-ONLY |
| BR-51 | Only the author can delete a confession | `LocalConfessionService.ts:119-122` | client | Yes | CLIENT-ONLY |
| BR-52 | An existing account at sign-up is logged in instead of creating a second one | `SignUpScreen.tsx:112-122` | client | Yes | CLIENT-ONLY |
| BR-53 | Login restores an account only after the code is verified | `LoginScreen.tsx` | client (mock) | Yes | MOCKED |
| BR-54 | Profile report reasons (5) + detail ≤ 300; confession report reasons (4) | `SafetyFlows.tsx`, `ConfessionService.ts` | client | Yes (validated enums) | CLIENT-ONLY |

## 5. Privacy data classification (brief §35)

Classes: **PUBLIC** (visible to eligible users on campus), **PRIVATE** (owner, plus the other Duo member where noted), **SENSITIVE** (elevated harm; minimise, encrypt, restrict), **SYSTEM ONLY** (never in any client response), **ADMIN ONLY** (back office, audited).

| Field | Class | Who can see it (TARGET) | CURRENT exposure risk (evidence) | TARGET control |
|---|---|---|---|---|
| College email | PRIVATE | Owner, admins (audited) | Plaintext in 3 localStorage keys (`currentUser.email`, `activeAccountEmail`, accounts) | Never in public DTOs; mask in logs |
| Date of birth (`birthday`) | **SENSITIVE** | Owner; derived **age** is PUBLIC | Plaintext in localStorage | Store as `date`; responses give age only |
| Identity / gender label + self-description | PUBLIC-by-choice (treat as sensitive in logs and analytics) | Eligible users (if shown) | Discover shows only binary `gender` for filtering | Product decision on display and filtering |
| Intent | PUBLIC | Eligible users | — | — |
| **Red flags + custom red flag** | **PRIVATE** (+ sensitive handling) | **Owner only** | **Plaintext in 3 localStorage keys** (probe 2) | Separate table; owner-only repository; encrypted custom text; excluded from DTOs, logs and analytics; contract tests |
| Name, username | PUBLIC | Eligible users | Username also shown on Confessions (pseudonymity risk, [03](03_FEATURE_COVERAGE_MATRIX.md) §8) | Product decision |
| College, program, year, semester, graduation year | PUBLIC | Eligible users | Free-text college editable (`EditProfile`) | College from verified membership |
| City, **campus location (e.g. hostel)** | PUBLIC (optional) | Eligible users | Shown on cards (`ProfileCardFace.tsx:131`) | **Safety review**: coarse values or opt-in |
| Bio, prompts, interests, vibes, rhythms, hangouts | PUBLIC | Eligible users | — | Moderation |
| Photos (approved) | PUBLIC | Eligible users via CDN | Data URLs in localStorage; stock faces | Signed or unguessable URLs; EXIF stripped server-side |
| Photos (pending / rejected) | PRIVATE / ADMIN ONLY | Owner / moderators | — | Private bucket prefix |
| Verification status (badge) | PUBLIC (boolean) | Eligible users | Static flags (M-14) | Derived from Verification rows |
| Verification details (method, confidence, audit/reference images) | **SYSTEM ONLY / ADMIN ONLY** (biometric) | Nobody / restricted admins | n/a | Short retention; KMS-encrypted S3; access audited |
| Likes sent | PRIVATE | Owner | `likedIds` local | — |
| Likes received ("likes you") | PRIVATE to recipient | Recipient only | `likesUser` flag on every bundled profile (M-13) | Never on other DTOs |
| Passes | SYSTEM ONLY | — | local | — |
| Blocks | PRIVATE | Blocker only | local | Never revealed to the blocked user |
| Messages, reactions | PRIVATE (2 members) | Members; admins only through a report case | local | Encryption at rest (RDS/KMS); access audited |
| Activity answers | SYSTEM ONLY until reveal → PRIVATE (members) | Members after reveal | Partner answers pre-loaded in the client (M-25) | Sealed storage |
| Shared moments | PRIVATE (members) | Members | local | Wiped on unmatch (policy) |
| Presence / room | PRIVATE (members) | The other member | simulated | Honour incognito / "away" choices |
| Reports (reporter, reason, detail) | **ADMIN ONLY** | Moderators | Discarded (M-20/21) | Reporter never revealed |
| Moderation cases and actions, admin notes | ADMIN ONLY | Moderators | missing | RBAC + audit |
| Confession author id | SYSTEM ONLY | — | author = username only | Never in responses |
| Plan / entitlement / quota | PRIVATE | Owner | Writable locally (probe 3) | Server-derived |
| Payment data (Razorpay ids, amounts, status) | **SENSITIVE** | Owner (summary), admins | none | No card data stored (Razorpay Checkout handles it); PCI scope stays with Razorpay |
| Settings | PRIVATE | Owner | placebo | — |
| Session / device / IP | SYSTEM ONLY | — | none | Hash IPs in logs; retention limits |
| Onboarding draft | PRIVATE (owner device) | Owner | Plaintext incl. red flags | Clear on submit (already done); consider not persisting red flags in the draft |
| Audit log | ADMIN ONLY | Security admins | none | Append-only |

## 6. Public and private profile data models (brief §10, TARGET)

```ts
// PROPOSED: returned to other eligible users (Discover, profile detail, Match Moment, Duo header)
interface PublicProfile {
  id: string;                 // opaque user/profile id (UUID), never derived from other data
  name: string;
  username: string;
  age: number;                // derived from birthDate; birthDate never leaves the server
  identity?: string;          // only if the product decides to show it
  college: { id: string; name: string };   // from verified membership
  program: string; year: string; semester?: string; graduationYear?: string;
  city?: string; campusLocation?: string;  // subject to safety review
  intent: { id: IntentId } | { custom: string };
  interests: Option[]; vibes: Option[]; rhythms: Option[]; hangouts: Option[];
  prompts: { question: string; answer: string }[];   // exactly 2
  bio: string;
  photos: { id: string; url: string; width: number; height: number }[]; // approved only, main first
  verified: { college: boolean; human: boolean };
}

// PROPOSED: returned only to the owner (GET /v1/me/profile)
interface PrivateProfile extends PublicProfile {
  email: string;
  birthDate: string;          // YYYY-MM-DD
  redFlags: RedFlagId[];      // PRIVATE: owner only
  customRedFlag: string;      // PRIVATE: owner only
  photosPending: { id: string; status: "processing" | "rejected" }[];
  completeness: number;       // computed server-side
  onboardingCompletedAt: string | null;
  version: number;            // optimistic concurrency for edits
}
```

**Never returned to another user:**
- `email`, `birthDate`, `redFlags`, `customRedFlag`
- `likesUser` or any like state other than the recipient's own
- ranking or relevance score
- verification internals
- block and report state
- account status details (a suspended user simply disappears)
- settings and entitlement
- internal ids of media objects in private storage

## 7. Retention and deletion (summary; details in [11](11_SECURITY_AUDIT.md) §7)

| Data | Proposed retention (policy to confirm with counsel) |
|---|---|
| Account + profile | Until deletion. Deletion request → grace period (e.g. 14–30 days) → erasure job |
| Messages, moments, activity data | Deleted with the Duo on unmatch or block (as the UI promises), **unless** tied to an open report (legal/safety hold) |
| Liveness reference/audit images | Minimal (e.g. delete after the decision, or a short fixed window); never used for other purposes |
| Reports, moderation actions, audit log | Fixed retention for safety and legal defence (define; e.g. 1–3 years) |
| Payments | As required by Indian tax/accounting law (confirm) |
| Logs | Short (e.g. 30–90 days) with redaction; DPDP Rules log requirements to be confirmed against the gazette text (UNKNOWN in Phase 0) |
