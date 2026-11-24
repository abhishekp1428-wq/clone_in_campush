# 11 · Security Reconnaissance

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Non-invasive audit: code reading, grep, dependency audit, and three local browser probes against a local preview build (scratchpad `phase0-probes.mjs` and `phase0-probe-onboarding.mjs`; not in the repo). **No secret values are reproduced anywhere in these documents.**
>
> Severity describes the impact **if the current implementation were used with real users**. Today the app holds no real users' data, so no live exposure exists (VERIFIED: no backend, no deployment config).

## 1. Secret and credential scan (brief §38; report format: FILE, TYPE, SEVERITY, RECOMMENDED ACTION)

Scope:
- the working tree (`frontend/**`, excluding `node_modules`/`dist`);
- **all git history** (1 commit).

Searched for:
- API keys and tokens (AWS `AKIA…`, Google `AIza…`, Razorpay `rzp_…`, Stripe, Slack, GitHub);
- private keys (`BEGIN … PRIVATE KEY`) and `.pem`/`.key` files;
- `.env*` files and `password=` / `secret=` / `token=` assignments;
- JWT-looking strings;
- private or internal URLs (`localhost` with credentials, `*.internal`, IP-embedded credentials).

| FILE | TYPE | SEVERITY | RECOMMENDED ACTION |
|---|---|---|---|
| — (no matches) | API keys / tokens / private keys / credentials | — | None required. Keep `.env*` gitignored (already) and add secret scanning to CI (gitleaks or GitHub secret scanning + push protection) |
| `frontend/src/data/googleDemoAccounts.ts:8` | **Personal data (not a secret)**: a person's name with a student-format college email address (value intentionally not reproduced) | Low (privacy) | Confirm with the owner whether it is a real address; remove it with the simulated Google chooser (M-05); avoid real PII in fixtures |
| `frontend/src/data/profiles.ts`, `frontend/src/data/demoPhotos.ts` | Third-party photos of real people (pravatar) used as fictional students | Medium (privacy / consent) if shipped | Exclude from production builds (M-15) |

Result: **0 secrets found** in the working tree or history (VERIFIED). Base44 keys or env vars: none (REMOVED).

## 2. Findings (CURRENT)

| ID | Area | Finding | Evidence | Severity if shipped | Recommended solution (not implemented) |
|---|---|---|---|---|---|
| S-01 | Authentication | OTP verified in the browser against a fixed code | `MockOtpService.ts:6,27` | **Critical** | Server-side Cognito EMAIL_OTP ([10](10_AUTH_AND_VERIFICATION_AUDIT.md) §5) |
| S-02 | Route protection | App access = `onboardingComplete` boolean in localStorage | `RequireOnboarding.tsx:8`; probe | **Critical** | Server session; every API authorises; UI guards are UX only |
| S-03 | Verification bypass | `/onboarding` is public; profile creation needs no verification (probe 1: fresh device → "1/16") | `AppScreens.tsx:43` | **Critical** | PR3 requires verified email + liveness server-side |
| S-04 | Trust in navigation state | `location.state.verifiedEmail` skips OTP on sign-up | `SignUpScreen.tsx:46-64` | High | Remove; verification lives in the session |
| S-05 | Account takeover (local) | Any account stored on a device can be restored by typing its email + the fixed code | `LocalAuthService.ts:71-74` | **Critical** | Server auth |
| S-06 | Payment trust / entitlements | The plan is set by the client; each plan choice refills likes; quota editable (probe 3: Crush+ Monthly + 9999 likes) | `AppProvider.tsx:313-324`; `persistence.ts` | **Critical** | Entitlements from verified payments only; server quota |
| S-07 | Authorization (Duo privacy) | Duo membership is implicit (local data); no authorization layer exists | `DuoLayout.tsx:52-54` | Critical in TARGET if not built | Membership check on every Duo REST call and socket join |
| S-08 | IDOR (TARGET risk) | Deterministic ids (`duo-${profileId}`) and client-chosen ids would be guessable if reused server-side | `state/duo/model.ts` `duoIdFor`; `lib/ids.ts` | High (TARGET) | UUIDv7; authorise by membership, never by id secrecy |
| S-09 | Sensitive data at rest (client) | DOB, email and **red flags** in plaintext in 3 localStorage keys; any XSS or shared-device user can read them | probe 2; `persistence.ts`; `onboardingDraft.ts`; `LocalAuthService.ts` | High | Server storage; the client caches the owner's data in memory; clear on logout |
| S-10 | Hidden game answers in the client | Partner's `lieIndex`, guess-me answers and written answers are present before reveal | `types/duo.ts:141-203`; `DuoPartnerService.ts:30-33` | Medium (integrity) | Sealed answers server-side |
| S-11 | Matching integrity | Match decided by a client-readable `likesUser` flag | `social.ts:144`; `types/profile.ts:44` | High (privacy: reveals who likes you) | Server-side mutual-like; never serialise |
| S-12 | Safety enforcement | Reports discarded; blocks one-sided and local | `SafetyFlows.tsx:101`; `LocalConfessionService.ts:124-129`; `social.ts:191-198` | **Critical** (dating-app safety) | Reports → moderation; blocks enforced both ways on every query and socket |
| S-13 | Input validation | All validation is client-side (onboarding limits, confession patterns, username rules) | `lib/onboarding.ts`, `lib/confessions.ts`, `lib/username.ts` | High (TARGET) | Mirror every rule server-side (shared schema package; zod/class-validator from OpenAPI) |
| S-14 | XSS | React escapes text; **no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`** (VERIFIED by grep). UGC (bio, prompts, messages, confessions) renders as text | grep | Low | Keep; add a CSP (S-16); sanitise nothing into HTML |
| S-15 | File uploads | Client accepts any `image/*` ≤ 25 MB and re-encodes to JPEG via canvas (**EXIF, including GPS, is dropped by re-encoding**: VERIFIED by code, `lib/image.ts:74-93`); stored locally | `lib/image.ts:96-114` | Medium (TARGET) | Server-side content sniffing, size limits in the presigned policy, re-encode + strip metadata server-side, malware/abuse scanning, moderation |
| S-16 | Security headers | No CSP, HSTS, X-Frame-Options/frame-ancestors, Referrer-Policy or Permissions-Policy (no hosting config exists; `index.html` has no CSP meta) | `index.html` | Medium | CloudFront response-headers policy: strict CSP (self + CDN + provider origins, e.g. Amplify/Rekognition, Razorpay Checkout), HSTS, `frame-ancestors 'none'`, `Permissions-Policy: camera=(self)` |
| S-17 | CORS | Not applicable today (no API) | — | — | Allow-list the app origin(s) only; credentials only with exact origins |
| S-18 | CSRF | Not applicable today | — | — | With cookie auth: `SameSite=Lax`, Origin/Referer checks and a CSRF token for state-changing requests; webhooks exempt but signature-verified |
| S-19 | Token handling | No tokens exist | — | — | BFF httpOnly cookies recommended ([10](10_AUTH_AND_VERIFICATION_AUDIT.md) §5); never localStorage |
| S-20 | WebSocket authorization | No sockets exist | — | — | Authenticate at handshake; authorise each room join; re-check on reconnect; evict on block/unmatch/ban; per-socket rate limits |
| S-21 | Rate limiting | None (no server). The client UI has a 24 s OTP resend cooldown only | `config/signup.ts` | High (TARGET) | WAF + app-level limits: OTP start/verify, likes, messages, confessions, reports, username checks, uploads |
| S-22 | Admin access | No admin surface exists | — | — (TARGET) | Separate admin app/realm, MFA, RBAC (moderator, support, finance, super-admin), IP allow-list option, full audit log |
| S-23 | Logging of sensitive data | No logging exists | — | — (TARGET) | Structured logs with a redaction list: email, DOB, red flags, message text, confession author, tokens, OTP codes, Razorpay signatures; hash IPs |
| S-24 | Dependency advisories | `npm audit`: **2 moderate**. `react-router` (transitive) and `react-router-dom` (direct) ≤ 7.17: **GHSA-wrjc-x8rr-h8h6** (open redirect via backslash in `<Link>`/`useNavigate`) and **GHSA-337j-9hxr-rhxg** (constructor injection via `deserializeErrors()` in SSR hydration). Fix: `react-router-dom@7.18.4` (major) | `npm audit --json` (2026-09-24) | Low today (INFERRED): every `navigate()`/`<Link to>` target is a `ROUTES` constant or a path built from app state (grep of all call sites), and the app uses `BrowserRouter` without SSR or data routers. Rises if deep links or a `?next=` redirect are added | Plan the v7 upgrade (P2); never navigate to user-supplied URLs without validation |
| S-25 | Third-party requests | Runtime image loads from `i.pravatar.cc` and `picsum.photos` leak the user's IP and Referer to third parties | `data/demoPhotos.ts` | Low–Medium | Remove in production (M-15) |
| S-26 | Impersonation of a third party | Simulated Google popup styled like Google's window | `GoogleOAuthPopup.tsx:25` | High (trust) | Delete (M-05) |
| S-27 | Clickjacking | No framing protection (see S-16) | — | Medium | `frame-ancestors 'none'` |
| S-28 | Pseudonymity of Confessions | Confession handle = Discover handle, so posts can be linked to profiles | `ConfessionCard.tsx:49`; `ProfileCardFace.tsx:120` | Medium (privacy / safety) | Product decision ([03](03_FEATURE_COVERAGE_MATRIX.md) §8) |
| S-29 | Location disclosure | Campus location (e.g. hostel names) shown on cards | `ProfileCardFace.tsx:131` | Medium (safety) | Safety review; coarse or opt-in |
| S-30 | Age assurance | 18+ enforced only by a self-declared DOB in the client | `lib/onboarding.ts` | High (legal) | Server enforcement; policy on stronger assurance (UNKNOWN requirement) |

## 3. Race conditions and consistency risks (brief §60)

| Race | CURRENT | TARGET control |
|---|---|---|
| Two likes spending the last quota unit | Possible across tabs/devices (independent localStorage copies) (INFERRED) | Conditional `UPDATE … WHERE used < allowance` in the like transaction |
| Duplicate like on double tap / retry | Prevented locally only | Unique `(from, to)` + `Idempotency-Key` |
| Both users like each other simultaneously → two Duos | n/a today | Unique pair constraint + `INSERT … ON CONFLICT DO NOTHING` + re-read |
| Message sent twice (retry, reconnect) | n/a | `clientMessageId` unique |
| Activity answered twice / reveal before both | n/a (simulated) | Unique answer rows; reveal checks both sealed in one transaction |
| Play/pause from both members at once | n/a | Server `version`, last-writer by server time |
| Webhook and client verify racing to grant an entitlement | n/a | Single idempotent state machine keyed by provider ids |
| Unblock racing a pending like | n/a | Block checks inside the like transaction |

## 4. Security requirements for the backend (TARGET checklist)

1. **Authentication:** Cognito JWT validation (JWKS, `iss`, `aud`/`client_id`, `token_use`, `exp`) on every request. Short access tokens; refresh rotation; global sign-out on ban.
2. **Authorization:** a policy layer per module:
   - owner checks for `/me` resources;
   - membership for Duos;
   - eligibility + blocks for profiles;
   - RBAC for admin;
   - **default deny**.
3. **Validation:** OpenAPI schemas generate request validators; body size limits; enum allow-lists (report reasons, emoji, room ids, activity kinds).
4. **Privacy by construction:** DTO allow-lists (no entity serialisation); contract tests asserting forbidden fields are absent.
5. **Rate limiting and abuse:** per route and per user; progressive delays on OTP; per-user caps on confessions and messages.
6. **Uploads:** presigned POST with conditions; server processing (re-encode, strip EXIF); moderation before public visibility.
7. **Payments:** verify Checkout signatures server-side; webhook HMAC over the raw body; idempotent event processing; entitlements only from verified state.
8. **Secrets:** AWS Secrets Manager or SSM; IAM roles (no static keys); GitHub OIDC for deploys; rotation.
9. **Transport and headers:** TLS everywhere; HSTS; CSP; CORS allow-list; secure cookies.
10. **Logging:** structured logs with redaction; security audit log (auth events, admin actions, privacy access); alerting on anomalies.
11. **Dependencies:** `npm audit` / Dependabot in CI; pin GitHub Actions by SHA; lockfile integrity.
12. **Data protection:** encryption at rest (RDS, S3 SSE-KMS); application-level encryption for red-flag free text; backups encrypted; least-privilege DB roles.
13. **Testing:** OWASP ASVS L2 as the baseline; authorization tests for every endpoint (IDOR suite); a pen test before launch.

## 5. Threat summary (TARGET)

| Threat | Asset | Control |
|---|---|---|
| Non-students joining | Campus trust | Domain allow-list + OTP + Google `hd` + liveness |
| Fake or catfish profiles | User safety | Liveness, photo moderation, optional face match (product decision), reports |
| Harassment and stalking | User safety | Blocks both ways, reports → action within an SLA, location minimisation, no people search |
| Private data leaks (red flags, DOB, messages) | Privacy | DTO allow-lists, owner-only tables, encryption, logging redaction |
| Payment fraud / spoofed entitlements | Revenue | Server verification + webhooks |
| Spam and abuse (confessions, messages, likes) | Community | Rate limits, moderation, account restrictions |
| Account takeover | Accounts | OTP throttling, short sessions, device/session revocation, security notifications |

## 6. Legal and privacy context (India): what was verified

| Item | Finding | Label |
|---|---|---|
| DPDP Act, 2023 | Enacted 11 Aug 2023 (Data Fiduciary / Data Principal / Consent Manager / Data Protection Board) | VERIFIED (PIB backgrounder) |
| DPDP Rules, 2025 | **Notified 14 Nov 2025**; an **18-month phased compliance** period (so most obligations fall around mid-May 2027, INFERRED from the dates) | VERIFIED (PIB backgrounder, 17 Nov 2025) |
| Consent notice | A separate, clear notice explaining the specific purposes is required | VERIFIED |
| Breach notification | Inform all affected individuals **without delay**, in plain language (what happened, likely impact, steps taken, contact for help) | VERIFIED |
| Board notification timeline (e.g. 72 h) | Widely reported, but **not confirmed from the official Rules text** (the MeitY PDF returned HTTP 403) | **UNKNOWN**: confirm with counsel |
| Contact point | Display contact details of a designated officer or DPO for data queries | VERIFIED |
| Data principal rights | Access, correction, updating, erasure, nomination; **respond within 90 days** | VERIFIED |
| Children | Verifiable parental consent for children's data (under 18 under the Act) | VERIFIED (consent requirement); the app's 18+ rule makes this a gate to enforce, not a flow to build |
| Penalties | Up to ₹250 crore (security safeguards failure); up to ₹200 crore (breach-notification or children's obligations); up to ₹50 crore (other violations) | VERIFIED |
| Log retention, erasure-after-inactivity classes | Reported in secondary sources; **not confirmed** from the official text | UNKNOWN |
| IT Act intermediary rules (grievance officer, takedown timelines for UGC such as confessions and photos) | Not researched in Phase 0 | **UNKNOWN**: legal review required before launch |

## 7. Data retention and deletion (TARGET, policy to be confirmed by counsel)

- **Account deletion (U3):**
  - Immediately hide the profile and end Duos for the partner.
  - Purge personal data after a grace period.
  - Retain only what law or safety requires: reports and moderation actions, payment records, and audit logs, in minimised form.
- **Unmatch or block:** delete Duo content as the UI promises ("both people lose its conversation, rooms and moments"), **except** content under an open report or legal hold. **The product copy must state this exception** once the policy is set.
- **Liveness artefacts:** delete reference and audit images promptly after the decision; keep only the decision, confidence and timestamps.
- **Photos:** delete S3 objects and variants on removal; CDN cache invalidation or short TTLs.
- **Backups:** encrypted, time-bounded; deletion propagates through backup expiry (document this in the privacy notice).
