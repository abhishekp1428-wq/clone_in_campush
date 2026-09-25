# Phase 5 API

## New

### `GET /v1/colleges` (public)

```json
{
  "colleges": [
    {
      "id": "0192f5c0-…c011",
      "slug": "mits-gwalior",
      "name": "MITS Gwalior",
      "city": "Gwalior",
      "emailDomains": ["mitsgwl.ac.in"],
      "googleSignIn": true
    }
  ]
}
```

Only active colleges and their active domains are listed. The list is informational; sign-in endpoints decide.

### `GET /v1/me/college` (member)

**200**:

```json
{
  "college": { "id": "…", "slug": "mits-gwalior", "name": "MITS Gwalior", "city": "Gwalior" },
  "verifiedEmail": "student@mitsgwl.ac.in",
  "method": "email_otp",
  "verifiedAt": "2026-09-25T09:30:00Z"
}
```

`method` is `email_otp` or `google_hd`.

| Status | `code` | When |
|---|---|---|
| 401 | `unauthenticated`, `session_expired` | No valid session |
| 403 | `college_verification_required` | No membership, or the college was deactivated |

## Changed

- `SessionUser` (in `GET /v1/auth/session`, `POST /v1/auth/email/verify` and `POST /v1/auth/google`) and `GET /v1/me` gain `college: CollegeSummary | null`. It is `null` only for accounts from before Phase 5.
- `POST /v1/auth/email/start`: **403** `college_email_required` for any address outside the active college domains. No challenge is created and no email is sent.
- `POST /v1/auth/email/verify`: **403** `college_email_required` if the domain was deactivated after the code was sent.
- `POST /v1/auth/google`:
  - **403** `college_email_required` when the Google address isn't a college address.
  - **403** `google_account_not_college` when the account isn't managed by the college (`hd` missing or different), or when Google sign-in is off for the domain.
