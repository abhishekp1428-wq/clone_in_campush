# 10 · Authentication, College Verification and Liveness Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Code traced: `pages/auth/SignUpScreen.tsx`, `pages/auth/LoginScreen.tsx`, `components/signup/*`, `services/{otp,google,college,liveness,auth}/*`, `state/AppProvider.tsx`, `app/RequireOnboarding.tsx`, `app/App.tsx`.

## 1. Current authentication journey (CURRENT, VERIFIED)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> join: /signup
    join --> otp: college email passes client suffix check (MockOtpService.sendCode)
    join --> googleResult: Continue with Google (simulated popup)
    otp --> verified: code == 123456 (checked in the browser)
    googleResult --> verified: chosen email ends with @mitsgwl.ac.in
    otp --> discover: account with a profile already exists ("Welcome back")
    googleResult --> discover: same
    verified --> humanIntro
    humanIntro --> camera
    camera --> verifiedFinal: MockLivenessService always passes (~9.7 s)
    verifiedFinal --> onboarding: finish() → beginVerifiedSignup(email) → /onboarding
    note right of onboarding
      BYPASS (VERIFIED by probe):
      /onboarding is a public route.
      A fresh device can open it
      directly and complete a profile
      with no email and no liveness.
    end note
```

**Session model (CURRENT):**
- There is **no session**. "Signed in" means `onboardingComplete === true` and `activeAccountEmail` in `campus_crush_state_v1`.
- `RequireOnboarding` only checks the boolean (`RequireOnboarding.tsx:8`).
- Logging out copies the whole local state into a local "account"; logging in copies it back (`LocalAuthService`, `parseAppState`).

## 2. Authentication behaviour matrix (brief §6)

Status words: **REAL · MOCKED · LOCAL · MISSING · PARTIAL**.

| Behaviour | CURRENT implementation | Evidence | Status | TARGET |
|---|---|---|---|---|
| Google sign-in | Simulated account chooser styled like Google's popup; no Google contact | `GoogleOAuthPopup.tsx:25,172`; `MockGoogleAuthService.ts:1` | **MOCKED** | GIS / Cognito federation + A4 |
| Google account selection | Pick a fictional account or type any email ("Use another account"); the first custom attempt fails on purpose | `MockGoogleAuthService.ts:21`; `SignUpScreen.tsx:156-168` | **MOCKED** | Google's real chooser |
| College email entry | `JoinCampusForm` | `JoinCampusForm.tsx` | UI REAL, logic LOCAL | — |
| Email validation | `isCollegeEmail`: lower-case `endsWith("@mitsgwl.ac.in")` | `DomainCollegeVerificationService.ts:17-19` | **LOCAL** | Server allow-list (A1) + client hint |
| OTP generation | none: the code is always `123456` | `MockOtpService.ts:6` | **MOCKED** | Cognito `EMAIL_OTP` |
| OTP delivery | none ("no email is sent") | `MockOtpService.ts:1-2`; `OtpStep.tsx:312-316` | **MISSING** | Cognito → SES (production access) |
| OTP verification | `code === "123456"` in the browser; returns a boolean | `MockOtpService.ts:27` | **MOCKED** | A2 (server) |
| Wrong OTP | "wrong" state + message; **no attempt limit** | `OtpStep.tsx:96,216-236` | PARTIAL (UI only) | Server attempt cap + lockout (`too_many_attempts`) |
| Expired OTP | UI timer compares `Date.now()` to `expiresAt` (120 s); the mock's `verifyCode` **never checks expiry** | `OtpStep.tsx:75-83,244`; `MockOtpService.ts:27` | PARTIAL (UI only) | Provider-enforced expiry |
| Resend OTP | `resendCode` → new `expiresAt` | `OtpStep.tsx:154-157` | MOCKED | A3 |
| Resend cooldown | 24 s UI countdown | `config/signup.ts`, `OtpStep.tsx:76` | PARTIAL (UI only) | Server cooldown + per-email/IP rate limits |
| Wrong college domain | Inline error before sending | `SignUpScreen.tsx:94-97` | LOCAL | `domain_not_allowed` from A1 |
| Account already exists (sign-up) | `logInWithVerifiedEmail` finds a local account with a profile → "Welcome back" → Discover | `SignUpScreen.tsx:112-119` | LOCAL | A2 returns `isNewUser=false` |
| Account not found (login) | `noAccount` step after the code; "Join with this email" hands `verifiedEmail` to sign-up **via router state** | `LoginScreen.tsx:67,163-178`; `SignUpScreen.tsx:46-64` | LOCAL + **PRODUCTION RISK** (M-09) | Unified start/verify: new users continue to verification server-side |
| Logout | Saves state into the local account; signs out of the device | `AppProvider` `logOut`; Settings | LOCAL | A6 (revoke refresh token, clear cookies, clear cache) |
| Session restoration | Automatic from localStorage on load; login restores the snapshot | `persistence.ts:154-175` | LOCAL | A7 / U1 at bootstrap; refresh on 401 |
| Token expiration | none (no tokens) | — | **MISSING** | Cognito access/ID ~1 h (configurable), refresh tokens; server checks `exp` |
| Refresh behaviour | none | — | **MISSING** | A5 (rotate); silent refresh before expiry |
| Unauthorized responses | none (no server) | — | **MISSING** | 401 → bootstrap re-auth; 403 → "not available" |
| Account switching | Only by logging out and logging in with another email (both accounts stay on the device) | Settings, Login | LOCAL | Same UX; server sessions per device |
| Auth errors | Google connection error screen with retry; camera denied/failed | `GoogleResultStep.tsx:138-146`; `CameraStep.tsx` | PARTIAL | Typed errors ([07](07_API_COVERAGE_MATRIX.md) §4) |
| Loading states | Sending / verifying / connecting / finding account (simulated latency) | `simulateLatency` in mocks | PARTIAL (fake timing) | Real request status |
| Passwords | None anywhere (by design; a legacy `password` field in old stored accounts is ignored) | `LocalAuthService.ts:22`; AGENTS.md | REAL design rule | Cognito passwordless only |

**Conclusion (VERIFIED):** authentication is **entirely mocked or local**. The `AuthService` interface does not implement authentication. It stores and restores browser snapshots keyed by an email string.

## 3. College verification audit (brief §7)

| Question | Finding | Label |
|---|---|---|
| College data | `COLLEGE_NAME` "MITS Gwalior", `COLLEGES` (6 entries for the onboarding picker, MITS Gwalior first), `CAMPUS_CITY`, `NEARBY_CITIES` (`config/campus.ts:4-24`) | VERIFIED |
| Domain data | `COLLEGE_EMAIL_DOMAIN = "mitsgwl.ac.in"` (`config/campus.ts:28`); one domain only | VERIFIED |
| Configuration | Compile-time constants; injected once into `DomainCollegeVerificationService` (`services/index.ts:38-39`) | VERIFIED |
| Domain validation | Client-side suffix check (no subdomain handling, no MX/Workspace check) | VERIFIED |
| Verification status | **Not persisted as a status.** There is `activeAccountEmail`, and a "Verified" badge in onboarding when `data.college === COLLEGE_NAME` (`StudyStep.tsx:63`); bundled profiles carry static `verified` flags | VERIFIED |
| Persistence | Email in `campus_crush_state_v1` and the accounts key | VERIFIED |
| User ↔ college relationship | `UserProfile.college` is a **free-text string** pre-filled from config; Edit profile lets the user change it | VERIFIED |
| Classification | **Frontend only · local · not backend-ready** (the interface exists, but its sync boolean contract must become a server decision) | VERIFIED |
| Hard-coded to `mitsgwl.ac.in`? | Yes: every location is listed in [04](04_MOCK_AND_STALE_DEPENDENCY_AUDIT.md) §6 | VERIFIED |
| Is the domain Google-hosted? | Yes: MX → `aspmx.l.google.com` (DNS lookup 2026-09-24), so Google `hd` verification is viable | VERIFIED (DNS) / INFERRED (`hd` value) |

**What must become configurable (TARGET):**
- `College(id, name, city, active)` + `CollegeDomain(domain, collegeId, active, googleHostedDomain?)`;
- verification records per user;
- `User.collegeId` set **only** from a verified email domain or a verified `hd`;
- UI copy reads the college from the session;
- admin CRUD for colleges and domains (AD8).

## 4. Human / liveness verification audit (brief §8)

| Aspect | CURRENT (VERIFIED) | Evidence |
|---|---|---|
| Service | `LivenessService.runChallenge(stream, {onStep, onPass, onFail}) → {cancel, fail}` | `services/liveness/LivenessService.ts` |
| Mock | Fixed timeline: center 1.7 s → look 1.5 s → blink1 1.6 s → blink2 1.6 s → more 1.6 s → checking 1.4 s → pass after 250 ms. **The stream is never analysed; it always passes** | `MockLivenessService.ts:12-47` |
| Camera UI | `HumanIntroStep` → `CameraStep` (`getUserMedia`, statuses requesting / live / denied / failed) → `CameraDenied` help | `CameraStep.tsx:12,58,80,186-199` |
| Verification state | Only the step machine position (`camera` → `verifiedFinal`); **nothing records that liveness passed** | `SignUpScreen.tsx:243-246` |
| Completion | `VerificationSuccessStep` → `finish()` opens the account and goes to onboarding | `SignUpScreen.tsx:179-182` |
| Failure | "We didn't catch that." + "Try again" (only if the camera track ends) | `CameraStep.tsx:161,189-199` |
| Persistence | None | — |
| Retry | Unlimited | — |
| Bypass | `/onboarding` directly (probe) | VERIFIED |

**What a production liveness provider needs (TARGET, Rekognition Face Liveness):**

1. **Backend: create a session.** `CreateFaceLivenessSession` in a supported Region (ap-south-1 is supported). Optionally set an S3 output config for audit images. Returns a `sessionId` to the client (V2).
2. **Client: run the check.** Amplify UI **`FaceLivenessDetector`** with `sessionId` and `region`. The component owns the camera, the guidance and the video streaming (`StartFaceLivenessSession`). It needs **AWS credentials in the browser** scoped to that call, typically a Cognito identity pool with an authenticated-role policy. The current custom blink UI (`CameraStep`) is replaced by the provider's component, with brand styling where permitted.
3. **Backend: decide.** `GetFaceLivenessSessionResults` returns a confidence score, a reference image and audit images. Apply the threshold and store a `Verification(kind=liveness, status, confidence, sessionId)` row. **Never** trust a client "pass".
4. **Policy:**
   - Attempt limits per user and day.
   - Retention of reference/audit images: minimal, encrypted, access-audited. This is biometric personal data (DPDP).
   - A manual-review fallback for repeated failures (accessibility).
   - Optionally, face matching of the liveness reference image against profile photos to deter catfishing. This is a **product decision**: it adds biometric processing and needs explicit consent.
5. **Gate:** PR3 (profile creation) and every discovery API require a passed liveness verification.

**Interface verdict:** redesign. `createSession()` + `complete(sessionId)`; the camera stream is not passed in ([05](05_SERVICE_ADAPTER_AUDIT.md) §2).

## 5. TARGET authentication architecture (PROPOSED)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (SPA)
    participant API as API (auth module)
    participant C as Amazon Cognito (Essentials)
    participant SES as Amazon SES (production access)
    participant DB as PostgreSQL
    B->>API: POST /v1/auth/email/start {email}
    API->>DB: domain in CollegeDomain allow-list?
    API->>C: InitiateAuth USER_AUTH (PREFERRED_CHALLENGE=EMAIL_OTP), or SignUp for new users
    C->>SES: send code (DEVELOPER email configuration)
    API-->>B: {challengeId, expiresAt, resendAvailableAt}
    B->>API: POST /v1/auth/email/verify {challengeId, code}
    API->>C: RespondToAuthChallenge (EMAIL_OTP)
    C-->>API: ID / access / refresh tokens
    API->>DB: upsert User (cognitoSub, email, collegeId), Verification(college_email)
    API-->>B: Set-Cookie (httpOnly, Secure, SameSite=Lax) + {user, isNewUser, onboardingState}
    Note over B,API: Liveness (V2/V3) must pass before PUT /v1/me/profile is accepted
```

**Token handling options (decision for Phase 5):**

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. BFF cookies (recommended)** | The API performs Cognito calls and holds tokens in httpOnly cookies (or a server session referencing them) | Tokens never reach JS (XSS can't steal them); one domain; easy revoke | CSRF protection needed (SameSite=Lax + CSRF token or Origin checks); the API sits on the auth path |
| B. Amplify in the browser | Client talks to Cognito directly; tokens in memory/localStorage | Less backend code; Amplify is already needed for liveness | Tokens exposed to XSS if stored in localStorage; the domain allow-list must also be enforced by a Cognito pre-sign-up Lambda trigger |

In both cases the API validates the Cognito JWT (signature via JWKS, `iss`, `aud`/`client_id`, `token_use`, `exp`) on every request. It enforces `User.status`, and WebSocket handshakes use the same credential.

**Cognito and SES prerequisites (official docs, VERIFIED):**
- Email OTP needs the **Essentials** feature plan or higher **and** an SES email configuration.
- SES starts in the **sandbox per Region**: verified recipients only, 200 messages/day, 1 message/s. Production access must be granted before real students can receive codes.
- A Mumbai user pool can use SES identities in Mumbai (or N. Virginia, Oregon, Ireland).

## 6. Security findings specific to auth (see [11](11_SECURITY_AUDIT.md) for the full list)

| # | Finding | Evidence | Severity (if shipped) |
|---|---|---|---|
| AU-1 | OTP accepted client-side with a fixed code | `MockOtpService.ts:27` | Critical |
| AU-2 | Verification bypass via the public `/onboarding` | probe 1 | Critical |
| AU-3 | Router-state hand-off treated as proof of email ownership | `SignUpScreen.tsx:46-64` | High |
| AU-4 | Guard = localStorage boolean | `RequireOnboarding.tsx:8` | Critical |
| AU-5 | Account restore by email string only (no proof bound to a session) | `LocalAuthService.ts:71-74`; `AppProvider` | Critical |
| AU-6 | No OTP attempt limits, no send throttling | `OtpStep.tsx`, `MockOtpService.ts` | High |
| AU-7 | Liveness always passes; the result is not recorded | `MockLivenessService.ts` | Critical |
| AU-8 | Simulated Google UI imitates a third party's login window | `GoogleOAuthPopup.tsx` | High (trust / brand) |
