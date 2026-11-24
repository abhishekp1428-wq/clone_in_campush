# Phase 4 mock-removal audit

Scope: everything that decided *who the student is* or *how they sign in*. Scan: `Mock*`, `Local*Service|Store|Repository|Sync`, `simulateLatency`, `useSimulatedLoad`, `demo`, `PROTOTYPE` across `frontend/src`, plus imports of the removed modules.

## Removed in Phase 4

| Item | Classification before | Replaced by |
|---|---|---|
| `services/otp/MockOtpService.ts` (fixed code `123456`, no email) | PRODUCTION RUNTIME MOCK | `HttpOtpService` → `/v1/auth/email/*` (Mailpit locally, SES deployed) |
| `services/auth/LocalAuthService.ts` (accounts in localStorage) | PRODUCTION RUNTIME MOCK | `HttpAuthService` + server sessions |
| `services/google/MockGoogleAuthService.ts`, `GoogleAuthService.ts` | PRODUCTION RUNTIME MOCK | `googleIdentity.ts` (Google Identity Services) → `/v1/auth/google` |
| `components/signup/GoogleOAuthPopup.tsx` (fake account chooser) | PRODUCTION RUNTIME MOCK | Google's own chooser |
| `data/googleDemoAccounts.ts` | PRODUCTION RUNTIME MOCK (fake people) | — |
| `DomainCollegeVerificationService.verifyGoogleAccount` (simulated latency) | PRODUCTION RUNTIME MOCK | Server verification of the Google ID token |
| "Demo mode — use code 123456" hint (OtpStep) and Help text | PRODUCTION RUNTIME MOCK | — |
| `config/signup.RESEND_COOLDOWN_S` (client-side cooldown) | STALE | Server `resendAfterSeconds` |
| localStorage `campus_crush_accounts_v1` and the unowned `campus_crush_state_v1` / `campus_crush_onboarding_draft_v1` | PRODUCTION RUNTIME MOCK data | Deleted at start-up; per-user keys (below) |
| `AccountSummary`, `SignupDraft`, `logInWithVerifiedEmail`, `beginVerifiedSignup` | DEAD CODE after the change | — |

Search after removal: none of `MockOtp`, `LocalAuthService`, `MockGoogle`, `googleAuthService`, `demoCode`, `GOOGLE_DEMO`, `verifyGoogleAccount`, `AccountSummary` or `signupDraft` remain in `frontend/src`.

## Kept, with owner phase

| Item | Classification | Why it is still here | Removed or replaced in |
|---|---|---|---|
| Per-user localStorage state (`campus_crush_state_v1:<userId>`: profile, plan, likes, Duos) and onboarding draft | LOCAL PRODUCTION IMPLEMENTATION | Profile and onboarding are not server-backed yet; keyed by the **server** user id, so never shown to another student | 7 (profile and draft), 9 (discovery), 10 (likes and quota) |
| `DomainCollegeVerificationService.isCollegeEmail` | LOCAL PRODUCTION IMPLEMENTATION (UI hint only) | Instant feedback; the server doesn't check domains yet | 5 (server authority, served domain list) |
| `MockLivenessService`, `CameraStep` flow | PRODUCTION RUNTIME MOCK | Human verification | 6 |
| `LocalUsernameService` | PRODUCTION RUNTIME MOCK | Username availability | 7 |
| `LocalPhotoStore`, `data/demoPhotos` "Add a demo photo" | PRODUCTION RUNTIME MOCK | Photos | 8 |
| `LocalProfileRepository` + `data/profiles`, `useSimulatedLoad` in Discover and Matches | PRODUCTION RUNTIME MOCK | Discover | 9 |
| `social.ts` likes, quota and matches; Plan selection without payment | PRODUCTION RUNTIME MOCK | Likes and quotas | 10 |
| Settings developer tools ("reset discovery demo", "erase all demo data") | PRODUCTION RUNTIME MOCK (developer) | Erase now also logs out through the API | 9–10 |
| `MockDuoPartnerService`, `LocalDuoSync`, `MockMusicService`, `MockMovieService`, `LocalConfessionService`, `SafetyFlows` "stays on your device" | PRODUCTION RUNTIME MOCK, **outside Phases 1–10** | Duo, rooms, confessions and reports have no phase in this plan | Listed in the final mock-elimination report |
| Landing page data and photos, `config/campus`, `data/music`, `data/movies` catalogues | LEGITIMATE STATIC CONTENT | Marketing copy and media catalogues | — |
| `src/test/http.ts`, `*.test.ts(x)`, `e2e/`, backend `tests/` doubles (`CapturingSender`, test Google key) | TEST-ONLY | — | — |

No production path falls back to fake data: if the API is unreachable, sign-in shows the error and the app shows a retry screen.
