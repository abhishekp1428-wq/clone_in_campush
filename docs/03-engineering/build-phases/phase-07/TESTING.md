# Phase 7 testing

| Suite | Covers |
|---|---|
| `backend/tests/profiles/test_onboarding.py` | Session and live check required; new student at the intro; progress stored encrypted (raw bytes contain no answers); the same student resumes on another device; last save wins; bounded progress (step, phase, sizes; college and photos refused); completion (college from the membership, custom answers flagged, draft deleted, audit); duplicate completion → 409; taken username; tidied custom answers; **every rule** (40 invalid cases) and **boundaries** (17 valid edge cases, e.g. 18 today vs 18 tomorrow, 3 and 8 interests, 1 and 5 red flags, 8- and 180-character bios); all problems reported together |
| `backend/tests/profiles/test_access.py` | Own profile before and after onboarding; red flags only through private preferences; public profile field set (no private or personal fields); blocked students; suspended and unknown profiles; verified-student requirement; edit with version; stale edit → 409; edits follow the same rules; the college can't be edited; a student can edit only their own profile; username change and collision; private preferences replace; username availability |
| `backend/tests/profiles/test_crypto.py` | Round trip; binding to owner and purpose; unique ciphertexts; tampering; rotation; bad keyrings |
| `backend/tests/profiles/test_catalog.py` | Catalogue and limits identical to the app's config |
| `backend/tests/db/test_migrations.py` | Still no drift (three-prompt migration included) |
| `frontend/src/services/profiles/HttpProfileService.test.ts` | Progress without the college or photos; resume drops unknown values; completion payload; 404 → null; edit with version; `userProfileFrom` has no red flags |
| `frontend/src/app/session.test.tsx` | No profile → onboarding (and no profile fetch); server profile → app; profile fetch failure → retry screen |
| `frontend/src/state/persistence.test.ts` | Per-student photos; pre-Phase 7 photos kept (red flags dropped); retired drafts removed |
| `frontend/e2e/onboarding.spec.ts` | **Milestone:** new account → verification → all 16 questions in the UI → complete → plan → reload and browser restart: profile persists. Also: resume after a reload **and on another device** (fresh login, same question); Edit profile change persists |

Totals: **pytest 375**, **Vitest 51**, **Playwright 15** (Edge, hermetic).
