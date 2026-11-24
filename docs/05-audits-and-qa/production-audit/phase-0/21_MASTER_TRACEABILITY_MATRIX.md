# 21 · Master Traceability Matrix (Frontend → Backend)

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> One row per **user-facing capability** (81 rows). Columns follow brief §44.
> "Current implementation" and "Current data source" are VERIFIED facts. "Required …" columns are TARGET (not implemented). "Tests" is always **none in repo** today; the cell names the test layers required.
>
> **Abbreviations:**
> - **AP** = `AppProvider` / `useApp()`
> - **LS** = localStorage (`campus_crush_state_v1` unless another key is named)
> - Test layers: **U** = unit · **C** = component · **API** = API integration · **WS** = WebSocket · **E2E** = end-to-end · **CT** = contract (forbidden fields)
> - Status words: MOCKED · LOCAL · PARTIAL · STATIC · MISSING · COMPLETE

## A. Landing, entry and authentication

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | View landing page | `/` (signed out) | `landing/LandingPage` + sections | component | — | Static site; demo from bundled data | `landing/data.ts`, pravatar/picsum | none | — | — | No | CDN | Claims must be true; CSP | E2E, link check | PARTIAL (claims, stock photos) |
| 2 | Landing → sign up / log in | `/` | `CtaLink`, `LandingNav`, `LandingFooter` | — | — | Router links | — | none | — | — | No | — | Session-based surface choice | E2E | COMPLETE (UI) |
| 3 | Choose sign up or log in | `/welcome` | `pages/Welcome` | — | ProfileRepository (faces) | Bundled faces | `data/profiles.ts` | none | — | — | No | — | Owned imagery | E2E | PARTIAL |
| 4 | Enter college email (domain check) | `/signup` | `JoinCampusForm` | component | CollegeVerificationService | Client suffix check | `config/campus.ts` | A1, C1 | auth, colleges | CollegeDomain | No | — | Server allow-list; enumeration-safe | U, API | MOCKED |
| 5 | Receive the OTP email | `/signup`, `/login` | `OtpStep` | component | OtpService | No email; fixed code | `MockOtpService` | A1 | auth | — | No | Cognito, SES | Throttling | API, E2E (staging inbox) | MISSING |
| 6 | Verify the OTP | same | `OtpStep` | component | OtpService | `code === "123456"` in the browser | mock | A2 | auth | User, AuthIdentity, Verification | No | Cognito | Attempt caps; single-use | API, E2E | MOCKED |
| 7 | Resend OTP with cooldown | same | `OtpStep` | component | OtpService | 24 s UI cooldown | mock | A3 | auth | — | No | Cognito | Server cooldown | API | PARTIAL |
| 8 | Continue with Google | `/signup` | `GoogleOAuthPopup`, `GoogleResultStep` | component | GoogleAuthService | Fictional chooser | `googleDemoAccounts` | A4 | auth, verification | AuthIdentity, Verification | No | Google, Cognito | Verify `aud`/`iss`/`exp`/`email_verified`/`hd` | API, E2E | MOCKED |
| 9 | Human (liveness) check | `/signup` | `HumanIntroStep`, `CameraStep` | component | LivenessService | Fixed timeline, always passes | mock | V2, V3 | verification | Verification | No | Rekognition, Amplify UI | Server decision; artefact retention | API, E2E | MOCKED |
| 10 | Log in with email + code | `/login` | `LoginScreen` | component | OtpService, AuthService | Mock code; local account lookup | LS accounts key | A1, A2 | auth | User | No | Cognito, SES | Session cookies | API, E2E | MOCKED |
| 11 | Restore the account after login | `/login` | `LoginScreen` | AP `logInWithVerifiedEmail` | AuthService | Copies the saved state snapshot back | LS `campus_crush_accounts_v1` | U1 | users | all per-user tables | No | — | Only after server auth | API | MOCKED |
| 12 | Existing account at sign-up → logged in | `/signup` | `SignUpScreen` | AP | AuthService | Local lookup | LS accounts | A2 (`isNewUser`) | auth | User | No | — | — | API | LOCAL |
| 13 | Log out | `/settings` | `Settings` | AP `logOut` | AuthService | Saves state into the local account; clears the device | LS | A6 | auth | (session) | `session:revoked` | Cognito | Token revocation | API, E2E | LOCAL |
| 14 | Session bootstrap on app open | all | `App`, `RequireOnboarding` | AP (`loadAppState`) | — | Reads LS; the flag decides access | LS | A7, U1 | auth, users | User | No | — | 401 handling | API, E2E | MISSING |
| 15 | Reach the app only when verified and onboarded | guard | `RequireOnboarding`, public `/onboarding` | flag | — | Bypassable (probe 1) | LS | server gates on PR3 / D1 | auth, profiles | Verification, Profile | No | — | Default deny | API, E2E | MISSING |

## B. Onboarding and profile

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 16 | Answer 16 onboarding steps with resume | `/onboarding` | `Onboarding`, `QuestionStep`, step components | component + draft | — | Local validation; draft saved | LS `onboarding_draft_v1` | PR3 (submit) | profiles | Profile, ProfilePrompt, ProfileSelection | No | — | Server validation mirrors BR-09…19 | U, API, E2E | LOCAL |
| 17 | Claim a username | `/onboarding`, `/edit-profile` | `UsernameField` | component | UsernameService | Local taken-list | bundled handles | PR1, PR2, PR3 | profiles | Profile.username (unique) | No | — | Rate-limit checks | API | MOCKED |
| 18 | Upload / reorder / remove photos | `/onboarding`, `/edit-profile` | `PhotoGrid` | component | PhotoStore | Canvas → data URL in LS; demo photos | LS `photos_v1`; pravatar | M1–M4 | media | MediaAsset, ProfilePhoto | `notification:new` (moderation) | S3, CloudFront, moderation | Presign conditions; EXIF strip; moderation; no stock faces | API, E2E | LOCAL |
| 19 | Keep red flags private | `/onboarding` | `RedFlagsStep` | component | — | Stored in plaintext; never rendered to others | LS (3 keys) | PR3 (private section), PR5 | profiles | PrivateRedFlag | No | — | Owner-only; encrypted text; excluded from DTOs, logs, analytics | CT, API | LOCAL (risk) |
| 20 | Preview and confirm the profile | `/onboarding` | `ProfilePreview`, `EditSectionsSheet` | derived | — | `completeOnboarding(buildUserProfile)` | LS | PR3 | profiles | Profile | No | — | Idempotent submit; verification gate | API, E2E | LOCAL |
| 21 | Choose a plan after onboarding | `/onboarding` | `Celebration`, `PlanScreen` | AP `choosePlan` | — | Free switch + likes refill | `config/plans.ts` | PY1, PY3 | payments | Plan, Subscription | No | Razorpay | Server entitlements | API, E2E | MOCKED |
| 22 | View own profile | `/profile` | `Profile` | AP `currentUser` | — | Local profile | LS | PR5, PY2, L3 | profiles | Profile | No | CDN | Owner only | C, API | LOCAL |
| 23 | Edit profile | `/edit-profile` | `EditProfile` | AP `updateCurrentUser` | PhotoStore | Local edit; college free text | LS | PR4, M1–M4 | profiles, media | Profile, … | No | S3 | `If-Match`; immutable DOB; college from membership | API, E2E | LOCAL |

## C. Discovery and matching

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 24 | See the discovery deck | `/discover` | `Discover`, `SwipeCard`, `ProfileCardFace` | AP social | ProfileRepository | `buildQueue` over bundled profiles | `data/profiles.ts` | D1 | discovery | Profile, Like, Pass, Block, Duo | No | CDN | Eligibility; blocks both ways; no scores or `likesUser` | API, CT, E2E | MOCKED |
| 25 | Like | `/discover` | `ActionBar`, `SwipeCard` | AP `likeProfile` | — | `applyLike` (client quota) | LS | L1 | matching | Like, QuotaPeriod, Duo | `match:new` to the other user | — | Idempotency; atomic quota | API (concurrency), E2E | MOCKED |
| 26 | Pass | `/discover` | `ActionBar` | AP `passProfile` | — | `applyPass` | LS | D3 | discovery | Pass | No | — | — | API | LOCAL |
| 27 | Undo the last pass | `/discover` | `PassToast` | AP `undoPass` | — | `applyUndo` | LS | D4 | discovery | Pass | No | — | Last pass only | API | LOCAL |
| 28 | View a profile + "why you're seeing them" | `?view=` | `ProfileDetail` | derived signals | ProfileRepository | Local lookup + `sharedContext` | bundled | PR6 (+ signals in D1) | profiles, discovery | Profile | No | CDN | 404 when blocked or unavailable | API, CT | MOCKED |
| 29 | Set discovery preferences and filters | `/preferences` | `Preferences`, `FilterSheet`, `FilterFields` | AP `updatePreferences` | — | Local | LS | D2 | discovery | DiscoveryPreference | No | — | — | API | LOCAL |
| 30 | Out of likes → plans | `/discover` | `LikesSheet` | AP `likeQuota` | — | Local quota | LS | L3, PY1 | matching, payments | QuotaPeriod | No | — | Server quota | API | LOCAL |
| 31 | Empty-deck states | `/discover` | `DeckEmptyState` | derived | — | exhausted / filtered / none | — | D1 (empty page) | discovery | — | No | — | — | C | COMPLETE (UI) |
| 32 | Match Moment | `/discover`, `/matches` | `MatchMoment` | like outcome | — | From the static `likesUser` | bundled | L1 response | matching | Duo | `match:new` | — | Never expose `likesUser` | API, E2E | MOCKED |
| 33 | People who like you (like back) | `/matches` | `LikesYouRail`, `LikesSheet` | derived | ProfileRepository | `peopleWhoLikeYou` over `likesUser` | bundled | L2, L1 | matching | Like | Optional | — | Visible to the recipient only | API, CT | MOCKED |
| 34 | Matches sections (new, active, conversations, past) | `/matches` | `Matches` | derived `matchSections` | ProfileRepository | Local Duos | LS | MA1 | matching, duos, messaging | Duo, DuoMember, DuoMessage | Badges | — | Own Duos only | API, E2E | LOCAL |
| 35 | Open a Duo from Matches | `/matches` → `/duo/:id` | `Matches`, `DuoLayout` | router | — | Local lookup | LS | DU1 | duos | Duo | Join `duo:{id}` | — | Membership authz | API, WS | LOCAL |

## D. Duo, conversation, activities, rooms, moments

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 36 | Duo home (presence, experiences, recommendations) | `/duo/:id` | `DuoHome`, `DuoHero`, `Experiences` | AP `duos` | DuoPartnerService, DuoSync | Simulated presence ("pace") | LS + scripts | DU1 | duos | Duo, DuoMember | **Yes** (`presence:*`) | — | Members only | API, WS, E2E | MOCKED |
| 37 | Send a message | `/duo/:id/chat` | `DuoChat` | AP `sendMessage` | DuoPartnerService (replies) | Local append; simulated reply | LS | MS2 | messaging | DuoMessage | **Yes** (`message:new`) | — | Members only; blocked → 403; length limits | API, WS, E2E | MOCKED |
| 38 | Retry a failed message | chat | `DuoChat` | AP `retryMessage` | — | Offline → failed → retry | LS | MS2 (same `clientMessageId`) | messaging | DuoMessage | Yes | — | Idempotency | API, WS | PARTIAL |
| 39 | React to a message | chat | `DuoChat` | AP `reactToMessage` | — | Local; the partner reacts by script | LS | MS3 | messaging | MessageReaction | Yes | — | ≤ 1 per person | API, WS | MOCKED |
| 40 | Typing indicator | chat | `DuoChat` | `pendingReply` | — | Simulated | scripts | socket `typing:*` | realtime | — | **Yes** | — | Throttle | WS | MOCKED |
| 41 | Read receipts | chat | `DuoChat` | message status | — | Simulated "read" regardless of the setting | scripts | MS4 | messaging | DuoMember.lastReadSeq | Yes | — | Honour the setting | API, WS | MOCKED |
| 42 | Conversation starters | chat | `DuoChat` | AP `setStarter` | — | Local suggestions | shared context | none (client) | — | — | No | — | — | U | COMPLETE (client) |
| 43 | This or That / Would You Rather | `/duo/:id/play/…` | `ChoiceGame` | AP `start/answerChoiceGame` | DuoPartnerService | Partner choice computed instantly | scripts | AC1–AC3 | activities | ActivityRun, ActivityAnswer, SharedMoment | **Yes** | — | Sealed answers; members only | API, WS, E2E | MOCKED |
| 44 | Two Truths & a Lie | play | `TwoTruths` | AP | DuoPartnerService | Partner statements + `lieIndex` in the client | scripts | AC1–AC3 (partner authors statements) | activities | same | Yes | — | `lieIndex` sealed | API, CT | MOCKED |
| 45 | Guess Me | play | `GuessMe` | AP | — | Answers from the partner's profile | bundled | AC1–AC3 | activities | same | Yes | — | Answer sealed until guessed | API | MOCKED |
| 46 | Our Questions / Campus Memory | room / play | `WrittenAnswer` | AP `lock…` | DuoPartnerService | Partner answer after a delay | scripts | AC1–AC3 | activities | same | Yes | — | Sealed | API, WS | MOCKED |
| 47 | First hangout plan + save | room | `FirstHangout` | AP `lockHangout`, `savePlan` | DuoPartnerService | Scripted partner picks | scripts | AC1–AC4 | activities | ActivityRun, Duo.savedPlanRunId | Yes | — | — | API | MOCKED |
| 48 | Campus Bingo | play | `CampusBingo` | AP `lockBingo` | DuoPartnerService | Scripted marks | scripts | AC1–AC3 | activities | same | Yes | — | — | API | MOCKED |
| 49 | Song Swap | play | `SongSwap` | AP `lockSongSwap` | MusicService, DuoPartnerService | Scripted pick; queues both | scripts + catalogue | AC1–AC3, DU6 | activities, duos | same + MusicQueueItem | Yes | Music provider (decision) | — | API | MOCKED |
| 50 | Music room: queue, play/pause follow, reactions | `/duo/:id/room/music` | `MusicRoom`, `QueueSheet` | AP room actions + player | MusicService, DuoSync | Synth player; simulated partner follows | `data/music.ts` | DU6–DU8, `media:*` | duos | MusicQueueItem, TrackReaction, DuoMediaState | **Yes** | Provider decision (Spotify constraints) | Members only; provider terms | WS, E2E | UI DEMO + MOCKED |
| 51 | Movie room: pick, watch, reactions, subtitles, "that scene" | `/duo/:id/room/movie` | `MovieRoom`, `Screening` | AP movie actions | MovieService | Canvas screening; scripted reactions | `data/movies.ts` | AC (movie_pick), DU8, DU10, DU11 | duos, activities | DuoMediaState, ActivityRun | **Yes** | TMDB (agreement) / none | Provider terms | WS, E2E | UI DEMO + MOCKED |
| 52 | Room presence (enter / leave) | rooms | `useRoomPresence` | AP `enterRoom/leaveRoom` | DuoSync | Simulated partner joins | scripts | socket `room:*` | realtime, duos | Redis presence | **Yes** | — | Members only | WS | MOCKED |
| 53 | Send an invitation | Duo home / rooms | `Invitations` | AP `sendInvitation` | — | Local; partner responds by script | LS | DU4 | duos | DuoInvitation | **Yes** | — | Members only; rate limit | API, WS | MOCKED |
| 54 | Respond to an invitation / expiry | Duo home | `Invitations` | AP `respondToInvitation` | — | Local; 24 h expiry | LS | DU5 + expiry job | duos | DuoInvitation | **Yes** | — | — | API, WS | MOCKED |
| 55 | Shared moments wall and timeline | `/duo/:id`, `/duo/:id/moments` | `MomentsWall`, `DuoMoments`, `MomentDetailSheet` | AP `duos[].moments` | — | Created locally by `withMoment` | LS | MO1, MO2 | activities | SharedMoment | **Yes** (`moment:created`) | — | Members only; wiped on unmatch | API, WS | LOCAL |
| 56 | Mute a Duo | Duo settings | `DuoSettingsSheet` | AP `setDuoMuted` | — | Local flag (no notifications exist) | LS | DU3 | duos | DuoMember.muted | No | — | — | API | LOCAL |
| 57 | Unmatch | Duo settings | `DuoSettingsSheet` | AP `unmatch` | — | Local end + wipe | LS | MA2 | matching, duos | Duo | **Yes** (`duo:ended`) | — | End for both; retention hold policy | API, WS, E2E | LOCAL |

## E. Safety and Confessions

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 58 | Report a profile | profile detail, Duo settings | `SafetySheet`, `SafetyFlows` | AP `hideProfile` | — | Hidden locally; **report discarded** | LS | R1 | moderation | Report, ModerationCase | No | — | Reporter anonymity; triage | API, E2E | MOCKED |
| 59 | Block a profile | same | `SafetyFlows` | AP `blockProfile` | — | Local; Duo removed | LS | B1 | moderation | Block | `duo:ended` + eviction | — | **Both directions, every endpoint and socket** | API (matrix), WS | LOCAL |
| 60 | Unblock | `/settings` | Blocked sheet | AP `unblockProfile` | — | Local (BR-31) | LS | B2, B3 | moderation | Block | No | — | — | API | LOCAL |
| 61 | Report a confession | `/confessions` | `ConfessionActionsSheet` | hook | ConfessionService | Hidden locally; **reason discarded** | LS `confessions_v1` | R1 | moderation | Report | No | — | Same as #58 | API | MOCKED |
| 62 | Read the confessions wall | `/confessions` | `Confessions`, `ConfessionCard` | `useConfessions` | ConfessionService | Seed wall + own posts | `data/confessions.ts`, LS | CF1 | confessions | Confession, ConfessionLove | Optional | — | Author id never serialised | API, CT | LOCAL + MOCKED seed |
| 63 | Post a confession | `/confessions` | `ComposerSheet` | hook | ConfessionService | Client regex guard; local save | LS | CF2 | confessions | Confession | Optional | — | Server validation; rate limit; moderation | U, API | LOCAL |
| 64 | Love a confession | `/confessions` | `ConfessionCard` | hook | ConfessionService | Local toggle | LS | CF4 | confessions | ConfessionLove | Optional | — | Idempotent | API | LOCAL |
| 65 | Delete own confession | `/confessions` | `ConfessionActionsSheet` | hook | ConfessionService | Local | LS | CF3 | confessions | Confession | No | — | Author only | API | LOCAL |

## F. Settings, account, payments, notifications, admin, misc

| # | Feature | Page | Frontend component | Frontend state | Service interface | Current implementation | Current data source | Required API | Backend module | DB entity | Realtime? | External provider | Security requirement | Tests needed | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 66 | Notification toggles | `/settings` | `Settings` | AP `settings` | — | Stored, not applied | LS | U2 | users, notifications | UserSettings | No | — | — | API | PARTIAL (placebo) |
| 67 | Incognito | `/settings` | `Settings` | AP | — | Stored, not applied | LS | U2 (+ D1 behaviour) | users, discovery | UserSettings | No | — | Real visibility effect | API | PARTIAL (placebo) |
| 68 | Read-receipts setting | `/settings` | `Settings` | AP | — | Stored, not applied | LS | U2 (+ MS4 behaviour) | users, messaging | UserSettings | Yes | — | — | API, WS | PARTIAL (placebo) |
| 69 | Dark theme | `/settings` | `Settings` | AP | — | Stored, not applied | LS | client-only | — | — | No | — | — | C | PARTIAL (placebo) |
| 70 | Blocked list | `/settings` | Blocked sheet | AP `blockedIds` | — | Local | LS | B3 | moderation | Block | No | — | — | API | LOCAL |
| 71 | Delete account | — | none | — | — | **Missing** ("erase all demo data" is a device reset) | — | U3 | users | User, DataRequest | `session:revoked` | Cognito (delete user) | Grace period, erasure job | API, E2E | MISSING |
| 72 | Export my data | — | none | — | — | **Missing** | — | U4 | users | DataRequest | No | — | 90-day SLA (DPDP) | API | MISSING |
| 73 | Consent to the privacy notice | sign-up | none | — | — | **Missing** (links to Privacy/Guidelines only) | — | U5 | users | Consent | No | — | Versioned notice | API, E2E | MISSING |
| 74 | Read Help / Privacy / Guidelines | `/help`, `/privacy`, `/guidelines` | `DocumentPage` pages | — | OtpService (`demoCode` in Help) | Static; Help/Privacy use prototype copy | static | none | — | — | No | — | Accurate production copy | E2E | STATIC (Help/Privacy need rewrite) |
| 75 | Developer resets | `/settings`, error fallback | `Settings`, `AppScreens` fallback | AP `resetDemo`, `resetDiscoveryDemo` | ConfessionService (`reset`) | Local wipes | LS | **none (remove)** | — | — | No | — | Not in production | — | UI DEMO |
| 76 | View plans and likes left | `/plan`, `/profile` | `Plan`, `PlanCard` | AP `plan`, `likeQuota` | — | Local | `config/plans.ts`, LS | PY1, PY2, L3 | payments, matching | Plan, Entitlement, QuotaPeriod | `entitlement:updated` | — | Server-derived | API | LOCAL |
| 77 | Upgrade to Crush+ (pay) | `/plan` | `Plan` | AP `choosePlan` | — | **Free switch; likes refill** | — | PY3, PY4, PY5 | payments | Subscription, Payment, Entitlement, WebhookEvent | `entitlement:updated` | Razorpay | Signature + webhook verification; idempotency | API (signed fixtures), E2E (test mode) | MISSING |
| 78 | Cancel / renew / payment failure | `/plan` | none | — | — | **Missing** | — | PY6, PY5 | payments | Subscription | Yes | Razorpay | — | API | MISSING |
| 79 | Receive notifications (in-app / email) | global | none (toasts only) | — | — | **Missing** | — | N1, N2 (+ SES) | notifications | Notification | **Yes** (`notification:new`) | SES | Preference-respecting; no PII in push | API, WS | MISSING |
| 80 | Moderate reports, act on users and content | admin | none | — | — | **Missing** | — | AD1–AD7 | admin, moderation | ModerationCase, ModerationAction, AuditLog | No | — | RBAC, MFA, audit | API, E2E | MISSING |
| 81 | Page not found / crash recovery | `*` | `NotFound`, `ErrorBoundary` | — | — | Static 404; the fallback offers "Clear demo data" | — | none | — | — | No | Error tracking | No demo wipes in production | E2E | COMPLETE (404) / PARTIAL (fallback) |

## Summary by status

| Status | Rows |
|---|---:|
| MOCKED (incl. UI DEMO rows #50, #51, #75) | 33 |
| LOCAL (incl. #62, local with a mocked seed) | 25 |
| PARTIAL (placebo toggles #66–69, claims/stock photos #1 and #3, cooldown #7, retry #38, fallback #81) | 9 |
| MISSING | 10 |
| STATIC / COMPLETE, client-only (#2, #31, #42, #74) | 4 |
| **Total capabilities** | **81** |

Every row requires backend work except #2, #31, #42 and #69, plus the static parts of #74 and #81.
