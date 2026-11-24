# Phase 5 implementation

## Backend: `app/modules/colleges/`

| File | Responsibility |
|---|---|
| `service.py` | `match_college` (active domain of an active college, exact match), `require_college` (403 `college_email_required`), `require_google_college` (adds the `hd` and Google-allowed checks: 403 `google_account_not_college`), `record_membership` (upsert the one membership, append the verification, audit), `membership_of`, `active_colleges` |
| `deps.py` | `CurrentMemberDep`: 401 without a session, 403 `college_verification_required` without an active membership. **Every member-only endpoint in later phases depends on it** |
| `router.py` | `GET /v1/colleges` (public list), `GET /v1/me/college` |
| `schemas.py` | `CollegeSummary`, `SupportedCollege`, `MembershipResponse` |
| `admin.py` + `app/cli.py` | Operator commands (below) |

Auth integration:

- `OtpService.start` refuses non-college addresses **before** rate limiting or sending anything.
- `verify` re-checks the college, because a domain may have been deactivated after the code went out, then records the membership with `otp_challenge_id`.
- `sign_in_with_google` applies `require_google_college` before creating or linking the user, then records a `google_hd` membership.
- `SessionUser` (in `/v1/auth/session` and the sign-in results) and `/v1/me` now include `college`.

### Launch data

Migration `5b0c8e1d2a47` (`20260925_0002_launch_college.py`) seeds **MITS Gwalior** with the domain `mitsgwl.ac.in`, with Google sign-in allowed. The domain's MX points to Google Workspace, as checked in Phase 0. The ids are fixed, so every environment matches. The downgrade removes exactly these rows.

### Operator CLI

Run it from `backend/`, against the configured database. Every change is audited.

```powershell
.venv\Scripts\python -m app.cli colleges list
.venv\Scripts\python -m app.cli colleges add --slug iiitm-gwalior --name "IIITM Gwalior" --city Gwalior
.venv\Scripts\python -m app.cli colleges add-domain --slug iiitm-gwalior --domain iiitm.ac.in [--google]
.venv\Scripts\python -m app.cli colleges deactivate --slug iiitm-gwalior          # or activate
.venv\Scripts\python -m app.cli colleges domain-deactivate --domain iiitm.ac.in   # or domain-activate
.venv\Scripts\python -m app.cli colleges domain-google --domain iiitm.ac.in --allow|--deny
```

Validation:

- Slugs are lower-case, hyphenated and at most 64 characters.
- Domains are IDNA-normalised hostnames, and a domain can belong to only one college.
- **Consumer webmail domains are refused** (gmail.com, outlook.com and others), so a typo can't open the app to everyone.

What deactivation does:

- **College:** stops new sign-ins, and member-only endpoints answer 403.
- **Domain:** stops new sign-ins with that domain.

## Frontend

- **Removed:** `CollegeVerificationService` and `DomainCollegeVerificationService`, the browser-side `endsWith("@mitsgwl.ac.in")` decision. Sign-up and Login send every address to the server and show its answer ("Use your college email.").
- **Session:** `SessionState.signedIn.user` is now a `MemberUser`, a user whose `college` is non-null. The type guarantees it.
  - A session for an account that never verified a college (possible only for accounts from Phase 4 development databases) is **ended** (server logout), never trusted.
  - Signing in again verifies the college.
- **Google:** "This isn't a college account" is back. It is driven by the server's `google_account_not_college` / `college_email_required`, and shows the Google address for context. The address is decoded from the ID token for display only.
- **College name:** the Discover header, onboarding's college default and the "Verified" badge in onboarding's college step now use the college from the session. Locking the profile's college to the verified membership (BR-11) is Phase 7.
