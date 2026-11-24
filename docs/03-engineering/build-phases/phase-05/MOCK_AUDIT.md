# Phase 5 mock-removal audit

Scan: `COLLEGE_NAME|COLLEGE_EMAIL_DOMAIN|COLLEGES|isCollegeEmail|collegeVerificationService` across `frontend/src`.

## Removed

| Item | Classification before | Replaced by |
|---|---|---|
| `services/college/DomainCollegeVerificationService.ts` + `CollegeVerificationService.ts` (browser decides membership by `endsWith`) | LOCAL PRODUCTION IMPLEMENTATION (Phase 0 M-06) | Server rules (`colleges` module); the UI shows the server's answer |
| Client pre-checks in `SignUpScreen` / `LoginScreen` | LOCAL | Server 403 `college_email_required` |
| `COLLEGE_NAME` in the Discover header and the onboarding "Verified" badge and default | STALE (assumed the college) | College from the server session |

## Remaining, with owner

| Item | Classification | Replaced in |
|---|---|---|
| `config/campus.COLLEGES` picker in onboarding and Edit profile (a student can type another campus) | LOCAL PRODUCTION IMPLEMENTATION | Phase 7: the profile's college is the verified membership (BR-11) |
| `createEmptyOnboardingData` / `buildUserProfile` default `COLLEGE_NAME` | LOCAL (overridden by the session college in onboarding) | Phase 7 (server onboarding) |
| `data/profiles.ts` bundled students "at" `COLLEGE_NAME` | PRODUCTION RUNTIME MOCK | Phase 9 |
| `COLLEGE_NAME` / `COLLEGE_EMAIL_DOMAIN` in the landing page, Help, Confessions and the Duo campus room | LEGITIMATE STATIC CONTENT (the launch campus's marketing and help copy) | Revisit with multi-campus |

No production path falls back to a local college decision.
