# 22 · Data Flow Diagrams

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Brief §43 asks for 12 diagrams. Each is shown as **CURRENT** (what the code does, VERIFIED) where a current flow exists, and **PROPOSED** (not implemented) for production. Other documents contain further diagrams: repository entry trace ([01](01_REPOSITORY_INVENTORY.md) §7), match sequence ([03](03_FEATURE_COVERAGE_MATRIX.md) §4), ER model ([06](06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md) §2), current Duo simulation ([08](08_REALTIME_COVERAGE.md) §1), auth state machine ([10](10_AUTH_AND_VERIFICATION_AUDIT.md) §1), deployment and CI/CD ([16](16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md)), module graph and phase chart ([20](20_PRODUCTION_BACKEND_ROADMAP.md)).

## 1. User authentication flow

**CURRENT (VERIFIED):** entirely in the browser; see the state diagram in [10](10_AUTH_AND_VERIFICATION_AUDIT.md) §1.

```mermaid
flowchart LR
  E["Email typed"] -->|"endsWith @mitsgwl.ac.in (client)"| O["OTP screen"]
  O -->|"code == 123456 (client)"| V["'Verified' step"]
  V --> H["Camera step (mock, always passes)"]
  H --> F["beginVerifiedSignup(email) → localStorage"]
  F --> OB["/onboarding"]
  X["Anyone"] -.->|"direct URL (bypass)"| OB
```

**PROPOSED:**

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as API (auth)
    participant C as Cognito (EMAIL_OTP)
    participant SES as SES
    participant G as Google
    alt College email
        B->>API: POST /v1/auth/email/start {email}
        API->>API: domain ∈ CollegeDomain? rate limits
        API->>C: InitiateAuth USER_AUTH / SignUp
        C->>SES: deliver code
        B->>API: POST /v1/auth/email/verify {challengeId, code}
        API->>C: RespondToAuthChallenge
        C-->>API: tokens
    else Google
        B->>G: Sign in with Google
        G-->>B: ID token
        B->>API: POST /v1/auth/google {credential, nonce}
        API->>API: verify signature, aud, iss, exp, email_verified, hd ∈ allowed
    end
    API-->>B: httpOnly session cookies + {user, isNewUser, onboardingState}
```

## 2. Onboarding flow

**CURRENT (VERIFIED, `pages/Onboarding.tsx`):**

```mermaid
flowchart LR
  I["Intro"] --> Q["16 questions<br/>(draft saved to localStorage on every change)"]
  Q -->|"chapter breaks"| Q
  Q --> P["Preview → Confirm"]
  P -->|"completeOnboarding(buildUserProfile) → localStorage"| C["Celebration"]
  C --> PL["PlanScreen: choosePlan (free, refills likes)"]
  PL --> D["Discover"]
```

**PROPOSED:**

```mermaid
flowchart LR
  G{"Session + verified email + liveness passed?"} -- no --> R["Redirect to the missing verification step"]
  G -- yes --> I["Intro"] --> Q["16 questions (client draft)"]
  Q -->|"photos via media pipeline (M1–M3)"| Q
  Q -->|"username availability (PR1)"| Q
  Q --> P["Preview"] --> S["PUT /v1/me/profile (PR3, idempotent)"]
  S -->|"422 per-field"| Q
  S -->|"409 username taken"| Q
  S -->|"200"| C["Celebration"] --> PL["Plans (PY1, paid → Razorpay checkout)"] --> D["Discover (D1)"]
```

## 3. Profile creation flow (PROPOSED, server side)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant PR as profiles module
    participant V as verification
    participant M as media
    participant DB as PostgreSQL
    B->>PR: PUT /v1/me/profile {public fields, prompts, selections, photoIds, redFlags, customRedFlag}
    PR->>V: email verified AND liveness passed?
    V-->>PR: yes / no (403 verification_required)
    PR->>PR: validate all step rules (BR-09…BR-19), age ≥ 18 (BR-01)
    PR->>M: photoIds owned by the user, 2–6, not rejected?
    PR->>DB: BEGIN
    PR->>DB: upsert Profile (username unique → 409), ProfilePrompt, ProfileSelection
    PR->>DB: replace PrivateRedFlag rows (encrypted custom text)
    PR->>DB: set onboardingCompletedAt, write OutboxEvent(profile.completed)
    PR->>DB: COMMIT
    PR-->>B: PrivateProfile (owner only)
```

## 4. Discover flow

**CURRENT (VERIFIED):**

```mermaid
flowchart LR
  P["PROFILES (14 bundled)"] --> R["LocalProfileRepository.list()"]
  R --> Q["buildQueue: exclude liked/passed/blocked/matched,<br/>matchesPreferences, hidden relevance, stableHash tiebreak"]
  Q --> C["SwipeCard (4 variants)"]
  C -->|"like"| L["applyLike (client)"]
  C -->|"pass"| PS["applyPass → PassToast (undo)"]
```

**PROPOSED:**

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant D as discovery module
    participant MOD as moderation (blocks)
    participant DB as PostgreSQL
    B->>D: GET /v1/discovery/feed?cursor
    D->>DB: candidates: same college, verified, onboarded, active, discoverable, not self
    D->>MOD: exclude blocks (both directions) and the viewer's reports
    D->>DB: exclude liked, passed, in-Duo, then apply preferences and filters
    D->>D: rank by hidden relevance, stable per-session order
    D-->>B: {items: PublicProfile + signals (no score, no likesUser), nextCursor}
    B->>D: POST /v1/discovery/passes {profileId}
    B->>D: DELETE /v1/discovery/passes/last (undo)
```

## 5. Like → Match flow (PROPOSED)

```mermaid
sequenceDiagram
    autonumber
    participant A as User A (browser)
    participant API as matching module
    participant DB as PostgreSQL
    participant OB as Outbox → realtime / notifications
    A->>API: POST /v1/likes {profileId: B} + Idempotency-Key
    API->>DB: BEGIN
    API->>DB: canInteract(A, B)? (no block either way, B eligible)
    API->>DB: INSERT Like(A→B) ON CONFLICT DO NOTHING
    alt already liked
        API-->>A: previous outcome (no spend)
    else new like
        API->>DB: UPDATE QuotaPeriod SET used = used + 1 WHERE used is below allowance
        alt no rows updated
            API->>DB: ROLLBACK
            API-->>A: 403 no_likes {resetsAt}
        else spent
            API->>DB: SELECT Like(B→A)
            alt reciprocal like exists
                API->>DB: INSERT Duo(low, high) ON CONFLICT DO NOTHING + 2 DuoMember rows
                API->>DB: OutboxEvent(match.created)
                API->>DB: COMMIT
                API-->>A: {outcome: matched, duoId, quota}
                OB-->>A: match:new (echo to other devices)
                OB-->>A: (B) match:new + notification
            else no reciprocal like
                API->>DB: OutboxEvent(like.received) for B (aggregated)
                API->>DB: COMMIT
                API-->>A: {outcome: liked, quota}
            end
        end
    end
```

## 6. Match → Duo flow

**CURRENT (VERIFIED):** `applyLike` → `newDuo(profileId)` with id `duo-{profileId}` → MatchMoment → "Start your Duo" → `/duo/duo-{id}` (`state: {fromMatch: true}`) → DuoLayout resolves the Duo from local state.

**PROPOSED:**

```mermaid
sequenceDiagram
    autonumber
    participant A as User A
    participant B as User B
    participant API as API
    participant RT as Socket.IO gateway
    Note over API: Duo + DuoMember rows created in the like transaction (diagram 5)
    API-->>A: {outcome: matched, duoId}
    A->>A: MatchMoment → navigate /duo/{duoId}
    A->>API: GET /v1/duos/{duoId} (membership checked)
    API-->>A: snapshot (partner PublicProfile, rooms, invitations, moments, version)
    A->>RT: join duo:{duoId} (authz: member + active + no block)
    RT-->>B: match:new via user:{B}
    B->>API: GET /v1/duos/{duoId}
    B->>RT: join duo:{duoId}
    RT-->>A: presence:update (B online)
```

## 7. Duo realtime architecture (PROPOSED)

```mermaid
flowchart LR
  subgraph Clients
    A["User A browser<br/>SocketDuoSync (implements DuoSync)"]
    B["User B browser"]
  end
  A <-->|"WebSocket (auth at handshake)"| ALB["ALB (WebSocket,<br/>stickiness only if long-polling)"]
  B <--> ALB
  ALB <--> N1["API task 1<br/>REST + gateway"]
  ALB <--> N2["API task 2<br/>REST + gateway"]
  N1 <-->|"pub/sub adapter"| R[("Redis / Valkey<br/>adapter, presence TTL keys,<br/>rate limits")]
  N2 <--> R
  N1 --> PG[("PostgreSQL<br/>Duo, messages, runs, answers,<br/>moments, OutboxEvent")]
  N2 --> PG
  W["Worker: outbox dispatcher"] --> PG
  W -->|"emit to duo:{id} / user:{id}"| R
  A -.->|"on reconnect: GET snapshot / afterSeq"| N1
```

Commands (send message, answer, react, media) are validated and persisted, then emitted. Clients dedupe by id / `seq` / `version` and resync over REST after reconnect ([08](08_REALTIME_COVERAGE.md) §8).

## 8. Photo upload flow

**CURRENT (VERIFIED):** file → `preparePhoto` (canvas JPEG ≤ 1080 px, EXIF dropped) → `LocalPhotoStore.save` (data URL in localStorage) → `local-photo:<id>` in the profile. Diagram in [12](12_MEDIA_AND_STORAGE_AUDIT.md) §1.

**PROPOSED:** presigned S3 → worker (validate, strip, resize, moderate) → CDN. Sequence in [12](12_MEDIA_AND_STORAGE_AUDIT.md) §3, summarised:

```mermaid
flowchart LR
  B["Browser: preparePhoto"] -->|"M1 presign"| API["media module"]
  B -->|"POST object"| S3[("S3 private")]
  B -->|"M2 complete"| API --> Q["queue"] --> W["worker: validate, strip EXIF, variants, moderation"]
  W -->|"approved"| CDN["CloudFront (OAC)"] --> V["Viewers"]
  W -->|"rejected"| N["notify owner"]
```

## 9. Payment flow

**CURRENT (VERIFIED):** `choosePlan(id)` → plan set + likes refilled locally; no payment.

**PROPOSED:** Razorpay subscription with server verification and webhooks. Full sequence in [13](13_PAYMENTS_AND_ENTITLEMENTS_AUDIT.md) §3, summarised:

```mermaid
flowchart LR
  B["Browser"] -->|"PY3 checkout"| API["payments module"] -->|"create subscription"| RZ["Razorpay"]
  B -->|"Razorpay Checkout"| RZ
  B -->|"PY4 verify signature"| API
  RZ -->|"webhook (X-Razorpay-Signature over raw body)"| API
  API -->|"dedupe event id → Subscription → Entitlement → QuotaPeriod"| DB[("PostgreSQL")]
  API -->|"entitlement:updated"| B
```

## 10. Report / moderation flow (PROPOSED)

**CURRENT (VERIFIED):** report → local hide; the reason is discarded ("reports stay on your device").

```mermaid
stateDiagram-v2
    [*] --> Submitted: POST /v1/reports (subject hidden for the reporter at once)
    Submitted --> Triaged: auto-priority (harassment/threats first), grouped into a ModerationCase per subject
    Triaged --> UnderReview: moderator assigned (AD1)
    UnderReview --> Actioned: warn / remove content / suspend / ban (AD2, AD4)
    UnderReview --> Dismissed: no violation
    Actioned --> Appealed: user appeal (support)
    Appealed --> Actioned: upheld
    Appealed --> Restored: overturned
    Actioned --> [*]
    Dismissed --> [*]
    Restored --> [*]
    note right of Actioned
      Enforcement: session:revoked for bans,
      content removed, Duos ended,
      audit log entry, reporter notified generically
    end note
```

## 11. Notification flow (PROPOSED)

Detailed in [14](14_NOTIFICATIONS_AUDIT.md) §3.

```mermaid
flowchart LR
  CMD["Domain command"] --> TX[("State + OutboxEvent<br/>same transaction")]
  TX --> D["Dispatcher"]
  D --> PREF{"Preferences, Duo mute,<br/>blocks, dedupe/aggregate"}
  PREF --> INAPP["Notification row → socket notification:new"]
  PREF --> MAIL["SES email (transactional/security)"]
  PREF --> PUSH["Web push (P2)"]
```

## 12. Overall frontend → backend → database architecture

**CURRENT (VERIFIED):**

```mermaid
flowchart TB
  subgraph Browser["Browser only (CURRENT)"]
    UI["React screens"] --> CTX["AppProvider (context, ~53 commands)"]
    CTX --> RULES["Pure rules: state/social.ts, state/duo/*"]
    CTX --> SVC["services/index.ts: Mock*/Local* implementations"]
    SVC --> DATA["Bundled data: profiles, confessions, music, movies, partner scripts"]
    CTX --> LS[("localStorage: 5 keys")]
    SVC --> LS
  end
  SVC -.->|"images only"| EXT["i.pravatar.cc, picsum.photos"]
```

**PROPOSED:**

```mermaid
flowchart TB
  subgraph Client["SPA (React + TS + Vite) on CloudFront/S3"]
    UI2["Screens (unchanged design)"] --> SVC2["Service adapters (HTTP / Socket.IO)"]
    SVC2 --> CACHE["Server-state cache"]
  end
  SVC2 -->|"REST /v1 (OpenAPI)"| API["NestJS + Fastify modular monolith<br/>(18 modules)"]
  SVC2 <-->|"Socket.IO"| API
  API --> PG[("PostgreSQL (RDS)")]
  API --> RD[("Redis / Valkey")]
  API --> Q["BullMQ workers"]
  Q --> PG
  API --> COG["Cognito + SES"]
  API --> REK["Rekognition Face Liveness"]
  API --> S3[("S3 media")]
  S3 --> CF["CloudFront"]
  API --> RZP["Razorpay"]
  API --> OBS["CloudWatch + OTel"]
```
