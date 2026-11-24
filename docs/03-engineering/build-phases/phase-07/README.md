# Phase 7 — Profile and the 16-step onboarding

The student's profile and their onboarding progress now live on the server.

| What | Details |
|---|---|
| Onboarding progress | Autosaved to the server about 0.5 s after each change, encrypted (it includes red flags and the birth date). It resumes after a refresh, a closed browser, or on another device |
| Checking | Every rule is enforced by the server at completion: age 18+, name and username, program, year, semester, graduation year, city, intent, the selection counts, red flags, prompts, bio and custom-text lengths |
| Separate responses | Three DTOs for three audiences: `OwnProfileResponse` (the student), `PublicProfileResponse` (other students: no birth date, identity, email or red flags) and `PrivatePreferencesResponse` (red flags, owner only) |
| Red flags | Encrypted at rest, reachable only through `/v1/profile/me/private-preferences`, and no longer part of the app's in-memory profile object |
| College | The profile's college is the verified membership (BR-11): never an answer, never editable |
| Photos | Stay on the device for one more phase; Phase 8 moves them to object storage |

The flow is the app's own 16 questions, verified against Phase 0: name and username, date of birth, identity, study (college, program, year, semester, graduation), where you're based, intent, interests, vibe, campus rhythm, red flags, first hangout, prompt 1, prompt 2, photos, bio, preview. The brief's list differs slightly (it has no "based" step and splits program and year); the app's actual flow was kept, as the brief instructs.

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Backend module, rules, encryption, frontend integration |
| [API.md](API.md) | Endpoints, DTOs, error codes |
| [SECURITY.md](SECURITY.md) | Private-data isolation, encryption and rotation, authorization |
| [TESTING.md](TESTING.md) | Tests and the E2E milestone |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | MW-021 (field-encryption keys) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | What moved to the server, what remains local |
| [DONE.md](DONE.md) | Gate evidence |
