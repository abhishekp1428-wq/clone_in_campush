# Phase 6 testing

Rekognition has no sandbox. Its adapter is tested against **botocore's Stubber**, which validates every request against the real SDK model. That check caught malformed session ids in our first test draft. The flows are tested through the real API with the local provider, and with a scripted provider for every outcome.

| Suite | Covers |
|---|---|
| `backend/tests/verification/test_liveness.py` | Session and college required; origin; local end to end (session → decision → `humanVerified` in session and `/v1/me`, audit); no second check once verified; low confidence then retry; provider failed or expired; in progress (409 + `Retry-After`) then decided; abandoned; decision final and replayed (provider asked once); another student's session (404); unknown session; forged client result; provider outage on start (nothing stored) and on result (session stays open); provider switch; per-student rate limit |
| `backend/tests/verification/test_rekognition.py` | `CreateFaceLivenessSession` with no images; `AssumeRole` with the scoped policy and 900 s; results for each status (reference image ignored); `SessionNotFoundException` → expired; throttling, internal and access errors → retryable failure |
| `backend/tests/verification/test_config.py` | `local_dev` refused in development, staging and production; Rekognition needs a region and a role ARN (valid format); threshold range |
| `frontend/src/components/signup/CameraStep.test.tsx` | Unsupported browser; local provider pass; waits while in progress; failure → fresh check; expired; network failure → same decision asked again; daily limit (no retry); AWS component path (mocked in jsdom) with error mapping (two faces, camera denied) and pass |
| `frontend/src/app/session.test.tsx` | Not human-verified → sign-up |
| `frontend/e2e/verification.spec.ts` | **Milestone: auth → college → liveness** (real API, database, Valkey, Mailpit; Edge's fake camera): onboarding closed until the server records the pass, remembered across reloads; no second check; camera refused → help shown, not verified |

Totals: **pytest 262**, **Vitest 45**, **Playwright 12**.

Not covered locally: a live Rekognition session in a real browser. It is part of staging acceptance (MW-018): run the check on a phone and a laptop, and once with a photo held up to the camera (expected: not passed).
