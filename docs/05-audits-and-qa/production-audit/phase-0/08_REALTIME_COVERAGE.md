# 08 · Realtime Coverage (Duo, Chat, Rooms, Music, Movie, Moments)

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> **CURRENT: no realtime transport exists.** `LocalDuoSync` is an in-tab event bus, and every "other person" event is produced by the simulated partner (`MockDuoPartnerService` + `state/duo/scheduler.ts`) on a local timer (`AppProvider.tsx:194`). VERIFIED.

## 1. How the Duo works today (CURRENT, VERIFIED)

```mermaid
flowchart LR
  subgraph Browser["One browser tab (CURRENT)"]
    UI["Duo screens"] -->|"commands (useApp)"| AP["AppProvider"]
    AP -->|"pure rules"| R["state/social.ts + state/duo/*"]
    AP -->|"asks how the partner behaves"| MP["MockDuoPartnerService<br/>(stableHash + partnerScripts)"]
    R -->|"schedule PartnerEvent / pendingReply"| Q["duo.partnerEvents[]"]
    T["setTimeout(nextDueAt)"] -->|"applyDue(now)"| R
    AP -->|"publish DuoEvent"| BUS["LocalDuoSync (in-memory)"]
    BUS -->|"subscribe(duoId)"| UI
    AP -->|"persist"| LS[("localStorage<br/>campus_crush_state_v1")]
  end
```

- **Partner responses are deterministic.** Choices follow the partner profile's onboarding answers; timings come from `pace` (`live` or `later`), `joinDelayMs` and `thinkingMs`.
- **The "other person" exists only as bundled data plus scripts.** There is no second user, so there is nothing to synchronise, no ordering problem and no conflict. **The simulation therefore does not prove any realtime behaviour** (brief §16: "do not assume simulations are equivalent to backend requirements").

## 2. Duo screens audit (brief §16)

| Screen | Component | Reads | Writes (commands) | Simulation involved | TARGET realtime need |
|---|---|---|---|---|---|
| Duo Home | `DuoLayout` + `DuoHome` (`DuoHero`, `Experiences`, `Invitations`, `ConversationPreview`, `MomentsWall`, `WelcomeIntro`) | Duo aggregate, partner profile, presence (`partnerPresence(pace)`) | `markDuoSeen`, `markMomentsSeen`, invitations | presence, invitations from the partner, replies | presence, invitations, new moments, new messages, `duo:ended` |
| Duo Chat | `DuoChat` | messages, `pendingReply` (typing) | `sendMessage`, `retryMessage`, `reactToMessage`, `setStarter` | replies, typing, read marks, reactions | message, typing, read, reaction |
| Duo Room | `DuoRoom` → 6 room screens | room state, presence | `enterRoom` / `leaveRoom` (via `useRoomPresence`), media commands | partner joins, follows play/pause, reacts, adds to queue | presence per room, media state, reactions, queue |
| Duo Moments | `DuoMoments`, `MomentDetailSheet` | moments | — | moments created by simulated completions | `moment:created` |
| Duo settings | `DuoSettingsSheet` | — | mute, report, block, unmatch | copy says "answers and presence are simulated" (`:73`) | `duo:ended` to the partner |
| Activity screens | `DuoActivity` → 9 components | runs | start / answer / reveal / save | partner answers and thinking delays | `activity:*` |
| Invitation UI | `duo/home/Invitations.tsx` | invitations | send / respond | partner invites, sees, responds | `invitation:*` |

**Service boundaries found:**
- `DuoPartnerService` (18 methods, delete);
- `DuoSync` (keep);
- `LocalDuoSync` (replace);
- `MockDuoPartnerService` (delete);
- room state in `state/duo/rooms.ts`;
- activity rules in `state/duo/activities.ts`;
- the scheduler in `state/duo/scheduler.ts` (delete);
- model helpers in `state/duo/model.ts`.

There is **no** separate "activity service" interface; activities are pure state functions (see [05](05_SERVICE_ADAPTER_AUDIT.md) §2.1).

## 3. Duo chat audit (brief §17)

| Aspect | CURRENT (VERIFIED) | Evidence | TARGET |
|---|---|---|---|
| Message model | `{ id, from: "me"\|"them", text, time, status: sent\|read\|failed, reactions[] }` | `types/duo.ts:58-81` | `{ id, duoId, senderUserId, seq, clientMessageId, text, createdAt, deliveredAt?, readAt? }`; viewer-relative `from` computed per request |
| Sender / recipient | Viewer-relative (`me` / `them`); the recipient is implicit (the Duo) | same | Sender = session user; recipient = the other `DuoMember` |
| Timestamps | Client `Date.now()` | `social.ts:285-289` | Server timestamp + monotonic `seq` per Duo |
| Typing | Simulated `pendingReply.typingAt` → "typing" bubble (`DuoChat.tsx:166`) | `social.ts:343-351` | `typing:start/stop` (ephemeral, throttled, never persisted) |
| Read state | The partner "reads" at `typingAt` (`scheduler.ts` `deliverReply`) regardless of the read-receipts setting | `scheduler.ts` | `message:read {upToSeq}`; honour the read-receipt setting (product rule) |
| Delivery | Immediate local append | `social.ts:296` | Ack from the server with `{id, seq}`; the client shows sending → sent |
| Retries | `failed` only when `navigator.onLine` is false; tap to retry keeps the same id and re-sends | `social.ts:273-331`, `DuoChat.tsx:371-377` | Retry with the **same `clientMessageId`**; the server dedupes (unique index) |
| Duplicate prevention | none needed locally | — | `(duoId, senderUserId, clientMessageId)` unique |
| Ordering | Array order (append) | — | Order by `seq`; the client merges by `seq` after reconnect |
| Local persistence | Whole message list in localStorage | `persistence.ts` | Server; client cache only |
| Simulated messages | `partnerScripts.ts` replies; the partner "stops after a few" (`partnerReplies`) | `types/duo.ts:369` | Delete |
| Partner responses | `DuoPartnerService.nextReply`, `messageReaction` | `DuoPartnerService.ts:66-78` | Real user |
| Moderation | None | — | Length limits, abuse filters, report message (R1 `subjectType=message`) |
| Blocked / ended | The Duo disappears or ends locally | `social.ts:191-236` | 403/410 on send; socket eviction |

## 4. Rooms audit (brief §18), one room at a time

Current room map (VERIFIED, `pages/duo/DuoRoom.tsx:39-46`):
- `music` → `MusicRoom`
- `movie` → `MovieRoom`
- `games` → `GamesRoom`
- `questions` → `OurQuestions` (`WrittenAnswer`)
- `hangout` → `FirstHangout`
- `campus` → `CampusRoom`
- `moments` → redirect to the Moments page

| Room | Purpose | UI | Current data | State model | Mock logic | Realtime requirement | DB requirement | External provider | Events | Persistence (CURRENT) | Failure cases |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Music** | Listen together; queue; react; pick a song for each other | `MusicRoom`, `QueueSheet`, `TrackArt`, `SongSwap` | `data/music.ts` fictional catalogue; `STARTER_QUEUE` | `DuoMusicState {queue[], currentItemId, positionMs, reactions[], partnerListening}` | Partner joins (`joinDelayMs`), follows play/pause (`media_follow`), reacts (`trackReaction`), adds songs (`queueReply`) | presence in room; play/pause/seek follow; queue add; reactions | MusicQueueItem, TrackReaction, DuoMediaState | **Decision needed** (§6) | `room:enter/leave`, `media:command/state`, `queue:added`, `track:reaction`, `moment:created` (song loved) | localStorage | Empty queue shown; audio blocked until a tap (handled); no network failures modelled |
| **Movie** | Pick a film together; "watch"; react; "that scene…" | `MovieRoom`, `Screening` (canvas) | `data/movies.ts` fictional films, `MOVIE_PICK_OPTIONS` | `DuoMovieState {movieId, positionMs, subtitles, partnerWatching, sceneDiscussed}` + `MoviePickRun` | Partner picks (`moviePick`), watches along, reacts at scripted times (`screeningReactions`) | presence; synced play/pause/seek; reactions; pick rounds | DuoMediaState, ActivityRun(movie_pick), SharedMoment | **Decision needed** (§7) | `activity:*` (movie_pick), `media:*`, `scene:reaction`, `moment:created` (movie night) | localStorage | none modelled |
| **Games** | This or That, Would You Rather, Two Truths & a Lie, Guess Me | `GamesRoom`, `ChoiceGame`, `TwoTruths`, `GuessMe` | `data/duoActivities.ts` questions; partner onboarding answers | Runs with rounds `{questionId, mine, theirs}`; `TwoTruthsRun {statements, lieIndex, guess}`; `GuessMeRun {rounds: {options, guess, answer}}` | Partner choice computed instantly from their profile + `thinkingMs` delay; two-truths statements generated from scripts; the guess-me answer comes from the partner's own profile | Per-round select → lock → reveal; partner presence "in activity" | ActivityRun, ActivityAnswer | — | `activity:started/answered/revealed/completed` | localStorage | invalid kind screen only |
| **Questions** | Answer an open question separately; reveal side by side | `OurQuestions` (`WrittenAnswer`) | `data/duoActivities.ts` | `OurQuestionsRun {questionId, mine, theirs, partnerDueAt, partnerAnsweredAt}` | Partner answer arrives after `delayMs` (scripted text) | answer locked → ready to reveal → reveal | ActivityRun, ActivityAnswer | — | same | localStorage | — |
| **First Hangout** | Build a first-hangout plan (where / mood / when); save "our plan" | `FirstHangout` | `HANGOUT_STEPS`, `HANGOUT_MAX_PICKS` | `FirstHangoutRun {mine, theirs: HangoutPicks}` + `savedPlanRunId` | Partner picks scripted | lock → reveal overlap; save plan | ActivityRun, ActivityAnswer, Duo.savedPlanRunId | — | same + `plan:saved` | localStorage | — |
| **Campus** | Campus Bingo, Campus Memory | `CampusRoom`, `CampusBingo`, `WrittenAnswer` (CampusMemory) | `CAMPUS_BINGO`, memory prompts | `CampusBingoRun {mine[], theirs[]}`, `CampusMemoryRun` | Partner marks and answers scripted | lock → reveal overlap | ActivityRun, ActivityAnswer | — | same | localStorage | — |
| **Shared Moments** | The Duo's shared history | `DuoMoments`, `MomentsWall`, `MomentCard`, `MomentDetailSheet` | `duo.moments[]` | `SharedMoment {id, room, type, title, detail, createdAt, runId}` | Created by simulated completions | `moment:created` push | SharedMoment | — | `moment:created` | localStorage | empty state "Nothing kept yet." |

**Is SELECT → LOCK → COUNTDOWN → REVEAL → REACTION frontend-only today?** **Yes** (VERIFIED):
- **Select and lock** are local state transitions (`state/duo/activities.ts`).
- **Countdown** is a UI timer on the partner's simulated `thinkingMs` / `partnerDueAt`.
- **Reveal** happens as soon as the local scheduler marks the run `readyToReveal`.
- **Reactions** are scripted.

**What must move server-side for authoritative shared state (TARGET):**
- **Run records:** creation, with one open run per kind and Duo.
- **Answers:** sealed per member.
- **Readiness:** computed server-side, i.e. `readyToReveal` = both sealed.
- **Reveal:** its payload and moment creation (BR-43…46).
- **Media state:** the queue and current item/position, with authoritative server timestamps for play and pause.
- **Invitations:** with expiry.
- **Presence:** in Redis.
- **Client-local only:** countdown animations. The server sends `revealAt` or `ready` events and the client animates.

## 5. Shared moments audit (brief §21)

| Aspect | CURRENT (VERIFIED) |
|---|---|
| Data structure | `SharedMoment {id, room, type: ActivityKind \| "song_loved" \| "movie_night", title, detail, createdAt, runId}` (`types/duo.ts:242-254`) |
| Uniqueness | One moment per source `runId` (`state/duo/model.ts:102-103` `withMoment`) |
| Persistence | `duo.moments[]` in localStorage |
| Timeline / ordering | By `createdAt`; "new" = created after `DuoMember.momentsSeenAt` (`applyMarkMomentsSeen`, `social.ts:247-253`) |
| Retrieval | Home wall (`MomentsWall`), Moments page, detail sheet |
| Event | `duo:moment_created` published via `momentEvents(prev, next)` (`social.ts:383-403`) |
| Deletion / privacy | Wiped on unmatch (`social.ts:225`); removed with the Duo on block; private to the Duo (AGENTS.md) |

**Every event that can create a shared moment (VERIFIED by `withMoment` call sites):**

| # | Source | Condition | Location |
|---|---|---|---|
| 1–2 | This or That / Would You Rather completed | Something matched **or** it's the first completed run of that kind | `state/duo/activities.ts:120-123` |
| 3 | Two Truths guessed | On guess (completed) | `activities.ts:162` |
| 4 | Guess Me finished | When done | `activities.ts:212` |
| 5 | Our Questions revealed | Question resolved | `activities.ts:355` |
| 6 | Campus Memory revealed | Prompt resolved | `activities.ts:368` |
| 7 | First Hangout revealed | Overlap computed | `activities.ts:376` |
| 8 | Campus Bingo revealed | Shared marks | `activities.ts:387` |
| 9 | Song Swap revealed | Songs queued for each other | `activities.ts:393` |
| 10 | Movie chosen ("What should we watch?") | On `chooseMovie` | `activities.ts:423` |
| 11 | Song loved | Both reacted to the same track | `state/duo/rooms.ts:127-129` |
| 12 | "That scene…" (movie night) | `discussScene`, once per movie | `state/duo/rooms.ts:243-247` |

TARGET: moments are created **only by the server**, inside the same transaction as the reveal or reaction that triggers them (unique `(duoId, sourceKey)`), then emitted as `moment:created`.

## 6. Music audit (brief §19)

| Component | What it is | Mock / local / third-party / real |
|---|---|---|
| `MusicService` (`services/music/MusicService.ts`) | Provider-neutral interface: `catalog`, `track`, `player`, `sourceLabel` | Interface (keep) |
| `MockMusicService` | Fictional catalogue; `sourceLabel = "Demo track · made in your browser"` | **Mock** |
| Media metadata | `data/music.ts` (228 lines): fictional titles and artists, scales and patterns for synthesis | **Local** (fictional) |
| Playback | `SynthPlayer` (Web Audio synthesiser, 459 lines); the `AudioContext` is warmed after the screen entrance (`whenSettled`); a tap is required before sound | **Local** |
| Queue | `DuoMusicState.queue` (`QueueItem {trackId, addedBy}`), `STARTER_QUEUE`, `addToQueue`, `playQueueItem` | **Local** state |
| Sync state | `partnerListening` (simulated); `mediaChanged` → the partner "follows" via `media_follow` events | **Mock** |
| Third-party | None | — |
| Real | Nothing (by design: "nothing licensed, nothing streamed") | — |

**Provider reality (official sources, researched 2026-09-24):**
- **Spotify Developer Policy:**
  - "Streaming of music sound recordings through the Spotify Platform shall only be made available to subscribers to the Premium Spotify Service."
  - Commercial uses of a streaming application (selling it, or selling advertising, sponsorships or promotions on it) are restricted.
  - Applications must not "segue, mix, re-mix, or overlap any Spotify Content with any other audio content", nor replicate Spotify's core experience.

  Source: developer.spotify.com/policy. VERIFIED (quoted clauses).
- **Spotify Web Playback SDK:** requires Spotify Premium. VERIFIED (previous research, developer.spotify.com/documentation/web-playback-sdk).
- **Spotify Web API access:**
  - Extended access criteria were tightened to organisations (blog, 15 Apr / 15 May 2025). PARTIALLY VERIFIED.
  - A Feb 2026 platform-security update changed Development Mode requirements. PARTIALLY VERIFIED (recorded during research; re-confirm before relying on it).
  - Jul 2026: up to 25 client IDs per developer account, a shared per-account quota, and 429 `QUOTA_EXCEEDED` responses. VERIFIED (developer.spotify.com/blog/2026-07-23-web-api-quota-updates).
- **Implication (INFERRED, needs legal review):**
  - The prototype's "listen together" can't be mapped onto Spotify as-is, because:
    - both users would need Premium;
    - synchronised playback in a monetised dating app raises the commercial-use and "core experience" restrictions;
    - a small developer may not obtain extended quota.
  - Options:
    - **(a)** keep in-app original or licensed-for-app music (the current synthesised demo is honest but not a product);
    - **(b)** deep-link each user to their own music app with a shared "now listening" marker and **no** embedded playback;
    - **(c)** negotiate licensing (music licensing in India via rights organisations and labels; out of scope for engineering).

  **Decision owner: product and legal.** Engineering keeps `MusicService` provider-neutral.

## 7. Movie audit (brief §20)

| Concern | CURRENT | TARGET |
|---|---|---|
| `MovieService` | Interface with `catalog`, `movie`, `player: ScreeningPlayer`, `sourceLabel` | Split into **MovieMetadataService** (search, details, posters) and a separate **Watch mode** (no playback rights today) |
| `MockMovieService` | Fictional films; `DemoScreeningPlayer` (setInterval end-watch, `:111`); "Demo screening · drawn in your browser" | Remove from production, or keep as clearly labelled original content |
| Metadata | `data/movies.ts`: fictional titles, moods, scenes | Provider (TMDB) **only with a commercial agreement**, or a curated in-house list |
| Search | **None** | Server-proxied search (cached; never expose provider keys) |
| Posters | None (canvas scenes) | Provider images (terms-bound) or none |
| Selection | `movie_pick` run (rounds of options) → `chooseMovie(together)` → `movie_night` moment | Same flow, server-authoritative |
| Watching / sync | Local canvas "screening" with a synthesised score; partner watching simulated; scripted reactions | No streaming rights. Realistic TARGET: **"watch party" coordination** (shared timer, play/pause, reactions) while each person watches via their own legal service, or original in-app content |

**Provider reality:**
- **TMDB:** free API use is for non-commercial purposes. Commercial use (including monetised apps) requires a separate agreement with TMDB and possibly fees. Attribution is required: the logo and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB." Sources: themoviedb.org/api-terms-of-use, themoviedb.org/api-for-business. VERIFIED.
- **Streaming or playback rights:** none exist in the repo or in any provider researched. Metadata ≠ rights. INFERRED requirement: licensing from rights holders or OTT partners; out of scope for Phase 1–15.

## 8. Realtime event catalogue (brief §36, TARGET)

**Transport:** Socket.IO over WebSocket, authenticated at handshake (session cookie or short-lived token; re-validated on reconnect). Rooms: `user:{userId}` (personal notifications) and `duo:{duoId}` (members only; the server checks membership on join and evicts on unmatch or block).

**Command pattern:** commands carry `clientCommandId`. The server ACKs with the resulting entity or `version`. Every server event carries `duoId`, `version` (Duo stream version or `seq`) and `at` (server time).

| Event (TARGET) | Maps from (CURRENT) | Direction / sender | Recipient / room | Payload | Server authority | Persistence | Reconnect behaviour | Duplicate handling |
|---|---|---|---|---|---|---|---|---|
| `presence:update` | `partnerPresence()` (simulated), `duo:joined/left` | server (from connects, heartbeats, room enter/leave) | `duo:{id}` | `{userId, state: online\|in_activity\|away\|offline, room?}` | Redis presence keys with TTL | **none** (ephemeral) | Snapshot on join (`presence:snapshot`) | Last-write-wins by server time |
| `room:enter` / `room:leave` | `enterRoom` / `leaveRoom`, `join_room` partner event | client → server | server → `duo:{id}` as `presence:update` | `{room}` | server validates the room id | none | Re-sent after reconnect (client knows its current room) | Idempotent |
| `typing:start` / `typing:stop` | `pendingReply.typingAt` (simulated) | client → server → other member | `duo:{id}` | `{userId}` | throttle (≥ 3 s) | none | Dropped | Idempotent |
| `message:send` (or REST MS2) | `sendMessage` | client → server | — | `{clientMessageId, text}` | validates, persists, assigns `seq` | **DuoMessage** | Client resends unacked messages with the same id | Unique `clientMessageId` |
| `message:new` | `duo:message_sent` | server → both members | `duo:{id}` | Message DTO (+ `seq`) | — | persisted before emit (outbox) | Client fetches `MS1 ?afterSeq=` on reconnect | Client dedupes by id / `seq` |
| `message:read` | `deliverReply` read marks (simulated) | client → server → other member | `duo:{id}` | `{userId, upToSeq}` | honour the read-receipt setting | DuoMember.lastReadSeq | Snapshot in DU1 | Monotonic (max) |
| `reaction:set` | `duo:reaction_added` (message / track / scene) | client → server → both | `duo:{id}` | `{target, emoji\|null}` | ≤ 1 per person per target | MessageReaction / TrackReaction | via snapshot | Upsert |
| `activity:started` | `duo:activity_started` | server → both | `duo:{id}` | `{runId, kind, startedBy}` | one open run per kind | ActivityRun | DU1 / AC5 snapshot | runId |
| `activity:answered` | `duo:activity_response` | server → both | `duo:{id}` | `{runId, userId, roundKey}` (**no answer content**) | sealed storage | ActivityAnswer | snapshot | (runId, userId, roundKey) unique |
| `activity:ready` | `readyToReveal` (scheduler) | server → both | `duo:{id}` | `{runId}` | both sealed | run.status | snapshot | idempotent |
| `activity:revealed` | `revealRun` | server → both | `duo:{id}` | `{runId, answers: {userId: payload}}` | reveal rules | run + answers | snapshot | idempotent |
| `activity:completed` | `duo:activity_completed` | server → both | `duo:{id}` | `{runId}` | — | run.status | snapshot | idempotent |
| `moment:created` | `duo:moment_created` | server → both | `duo:{id}` | SharedMoment | created in the same transaction | SharedMoment | MO1 since cursor | unique `(duoId, sourceKey)` |
| `media:command` | `mediaChanged`, `playQueueItem`, `media_follow` | client → server | — | `{media, action: play\|pause\|seek\|select, positionMs, itemId?}` | server stamps `effectiveAt`; last command wins by version | DuoMediaState | snapshot on join: `{playing, positionMs, at}` → client computes the offset | `version` check |
| `media:state` | `duo:media_play/pause` | server → both | `duo:{id}` | `{media, playing, positionMs, itemId, at, version}` | — | DuoMediaState | snapshot | version |
| `queue:added` | `addToQueue`, `queue_add` partner event | server → both | `duo:{id}` | QueueItem | — | MusicQueueItem | snapshot | id |
| `invitation:new` / `invitation:updated` | `duo:invitation`, `invite`, `invitation_seen`, `invitation_response` | server → both | `duo:{id}` + `user:{id}` (notification) | DuoInvitation | expiry job emits `expired` | DuoInvitation | snapshot | id + status machine |
| `duo:ended` | none (unmatch/block are local today) | server → both | `duo:{id}` then room closed | `{duoId, reason: unmatched\|blocked}` (reason hidden from the blocked side: "ended") | — | Duo.status | on reconnect: 410 | — |
| `match:new` | Match Moment (local) | server → the *other* user | `user:{id}` | `{duoId, profile}` | created in the like transaction | Duo | via MA1 | duoId |
| `notification:new` | none | server → user | `user:{id}` | Notification | — | Notification | N1 since cursor | id |
| `entitlement:updated` | none | server → user | `user:{id}` | `{planId, validUntil, quota}` | from webhook processing | Entitlement | U1 | version |
| `session:revoked` | none | server → user | `user:{id}` | `{}` | on ban, suspension or global sign-out | — | forces re-auth | — |

**Features that truly need realtime:**
- presence, typing, message delivery and read receipts;
- activity lock/reveal notification;
- media play/pause/seek follow;
- reactions, invitations, `duo:ended`, `match:new`.

**Features that do not:** discovery, profiles, confessions (live updates are optional, P2), settings and payments. Payments rely on a webhook → push `entitlement:updated` for UX only.

## 9. Scaling notes (official Socket.IO documentation)

- **Multiple nodes:** Socket.IO requires **sticky sessions** when running several servers **with HTTP long-polling enabled**. With **WebSocket-only** transport, plain round-robin load balancing works without stickiness. Source: socket.io/docs/v4/using-multiple-nodes. VERIFIED (search summary of the official page; direct fetch failed with a connection error).
- **Broadcasting across nodes** requires an adapter (Redis adapter or Redis Streams adapter). Source: socket.io/docs/v4/redis-adapter, socket.io/docs/v4/adapter. PARTIALLY VERIFIED (page titles found; the pages could not be fetched in this session).
- **Delivery:** the Redis pub/sub adapter does not persist packets. Missed events are recovered by the **REST resync** above (`afterSeq`, snapshots), not by the socket layer. INFERRED from the adapter design; confirm in the docs.
- **Load balancer:** AWS Application Load Balancer supports WebSockets and cookie-based stickiness (INFERRED from general AWS documentation; not re-fetched in Phase 0).

**Reconnect contract (TARGET, all MISSING today):**
1. Show a "Reconnecting…" UI state.
2. On reconnect, re-auth, re-join `user:` and `duo:` rooms, and request snapshots (`DU1` with `version`, `MS1 ?afterSeq=`, `MO1 ?after=`).
3. Resend unacked commands with the same ids.
4. Discard events with `version ≤ local version`.
