# Phase 7 mock-removal audit

Scan: `currentUser|updateCurrentUser|onboardingDraft|LocalUsernameService|parseUserProfile|buildUserProfile|COLLEGES` across `frontend/src`.

## Moved to the server

| Item | Classification before | Now |
|---|---|---|
| Own profile in localStorage (`currentUser` in the per-student app state) | LOCAL PRODUCTION IMPLEMENTATION | `OwnProfileResponse` from `/v1/profile/me`; the local copy is no longer written, and old copies are ignored (only their photos are kept) |
| Onboarding draft in localStorage (`state/onboardingDraft.ts`) | LOCAL PRODUCTION IMPLEMENTATION | Encrypted server draft; local draft keys are deleted at start-up |
| `completeOnboarding(buildUserProfile(...))` (the app decided the profile was valid) | LOCAL | `POST /v1/profile/onboarding/complete` with server rules |
| Edit profile's local save and completeness score | LOCAL | `PATCH /v1/profile/me` (versioned; server completeness) |
| `LocalUsernameService` (checked against the bundled demo profiles, with simulated latency) | PRODUCTION RUNTIME MOCK | `HttpUsernameService` → `/v1/profile/usernames/availability` |
| College picker in onboarding and Edit profile (any college, or free text) | PRODUCTION RISK (BR-11) | The verified membership, shown read-only |
| Red flags inside the app's profile object | PRIVACY RISK | Only in the onboarding answers and the owner-only endpoint |
| `parseUserProfile`, `buildUserProfile`, `readIntent` | DEAD CODE after the move | Removed |
| `config/campus.COLLEGES` (the old campus picker's list) | DEAD CODE after the move | Removed |

## Remaining, with owner

| Item | Classification | Phase |
|---|---|---|
| Profile photos (`LocalPhotoStore`, `profilePhotos` in local state, "Add a demo photo") | PRODUCTION RUNTIME MOCK | 8 |
| `LocalProfileRepository` + `data/profiles` (other students in Discover, Matches, Duo, Settings, Welcome) | PRODUCTION RUNTIME MOCK | 9. It is the *other students'* repository; the brief lists it under Phase 7, but its only honest replacement is the Discover feed |
| Plan chosen locally, no payment (`PlanScreen`, `choosePlan`) | PRODUCTION RUNTIME MOCK | 10 |

No production path falls back to a local profile: if the server's profile can't be loaded, the app shows the retry screen.
