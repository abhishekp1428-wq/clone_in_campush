# Phase 6 implementation

## Provider evaluation

| Option | Fit | Verdict |
|---|---|---|
| **Amazon Rekognition Face Liveness** | Managed passive-plus-light challenge with a published SDK flow: server `CreateFaceLivenessSession` / `GetFaceLivenessSessionResults`, and AWS's `FaceLivenessDetector` React component in the browser. Available in `ap-south-1`. Billed per check. The rest of the stack is on AWS (IAM roles, no keys) | **Chosen** |
| Azure AI Face liveness | Similar flow, but access is gated (limited-access application) and it's a second cloud | Not chosen |
| Commercial SDKs (iProov, FaceTec, Onfido…) | Strong, but contract-based pricing and heavier integration for a single-campus launch | Revisit at scale |
| Custom checks (blink or head-turn prompts) | Not a security control; forbidden by the brief | Removed |

Settings used:

| Setting | Why |
|---|---|
| `AuditImagesLimit: 0`, no S3 `OutputConfig` | Nothing biometric is stored |
| Default challenge (`FaceMovementAndLightChallenge`) | The strongest one the SDK offers |
| Pass threshold `LIVENESS_CONFIDENCE_THRESHOLD` = 80 (configurable, 50–100) | Tune it with real traffic, but never below 50 |

## Backend: `app/modules/verification/`

- **`providers.py`**
  - `RekognitionLivenessProvider`: boto3 in a worker thread.
    - `create_session` calls `CreateFaceLivenessSession`, then `sts:AssumeRole` on `LIVENESS_CLIENT_ROLE_ARN` with an inline policy allowing only `rekognition:StartFaceLivenessSession`, for 900 s (the STS minimum). The Rekognition session itself must start within 3 minutes.
    - `get_result` maps `SessionNotFoundException` to expired. Other SDK errors become `LivenessProviderError` (→ 503).
    - The reference image in the result is never read.
  - `LocalDevLivenessProvider`: see below.
- **`service.py`**
  - `start_check`: refuses students who are already verified (409); applies the per-student rate limit (`LIVENESS_ATTEMPT_LIMIT` per window); records the session and audits it.
  - `decide`:
    1. Locks the session row, which must belong to the caller; otherwise 404.
    2. A decided session returns its recorded decision.
    3. Otherwise it asks the provider:
       - still running → 409 `liveness_in_progress` with `Retry-After: 1`, until 10 minutes after the 3-minute start window, then *expired/abandoned*;
       - `EXPIRED` → *expired*;
       - `FAILED` → *failed/provider_failed*;
       - `SUCCEEDED` below the threshold → *failed/low_confidence*;
       - `SUCCEEDED` at or above it → *succeeded*, which sets `users.human_verified_at`.
    4. Audits `liveness.passed` or `liveness.not_passed`.
- **`router.py`**: both endpoints require `CurrentMemberDep` (session + verified college) and the trusted-origin check.
- **Session payloads:** `humanVerified` is added to `SessionUser` (session and sign-in results) and to `/v1/me`.
- **Errors:** a cross-cutting fix. `AppError(retry_after=…)` now always sends the `Retry-After` header as well.

## Local development and tests

`LIVENESS_PROVIDER=local_dev` is the default in `.env.example`. It is **refused at startup outside `local` and `test`**, and the provider's constructor refuses too.

- It creates `local-…` sessions and reports them as succeeded (confidence 99).
- The server still creates, decides, rate-limits and audits every check exactly as with Rekognition, so the whole sign-up path can run end to end without AWS.
- It is labelled on screen ("Local development check — the real liveness check runs in staging and production").

## Frontend

| Piece | What it does |
|---|---|
| `services/liveness/HttpLivenessService` | `startSession()` and `decide(id)`. `decide` waits while the API answers `liveness_in_progress`, for up to 15 tries |
| `components/signup/CameraStep` | Same heading, frame and privacy note as before. States: preparing, **unsupported device or browser**, **camera denied** (existing help), running, checking, **not passed → try again** (new session), **expired → try again**, **network failure → ask again** (same session, whose check may have passed), **daily limit** (no retry) |
| `liveness/RekognitionCheck` (lazy) | AWS's `FaceLivenessDetectorCore` with our credential provider. Its error states map onto the states above |
| `liveness/LocalDevCheck` | Real camera preview plus "Finish check", for `local_dev` sessions only |
| `app/RequireHumanVerified` | Onboarding and every tab need `humanVerified` from the server; otherwise sign-up resumes at the check |
| `SignUpScreen` / `LoginScreen` | Resume by server state: not human-verified → the check; verified → onboarding or Discover. The "nothing left to do" redirect is decided once, on entry, so it can't cut the flow short after the check passes |
| Build | AWS's component and its face-detection runtime are a **lazy chunk** (`liveness`, about 1 MB, loaded on the camera step only). The shared vendor group now takes only modules the first page needs, which also shrank what the first page downloads (about 300 KB, from about 470 KB) |
| Privacy page | States what now happens: the video goes to AWS for the check, and only the result is kept |
