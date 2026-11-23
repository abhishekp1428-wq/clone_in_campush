# Phase 20 API (admin console)

All routes are under `/v1/admin`. Authentication is the console's own
`cc_admin_session` cookie, or `Authorization: Bearer <token>`. A student's
session is **not** accepted on any of them.

The role column is the minimum needed; the server refuses below it with
`403 insufficient_permissions`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/auth/login` | — | Address + TOTP code; sets the session cookie |
| POST | `/auth/logout` | any | Ends the session |
| GET | `/me` | any | The signed-in operator and their role |
| GET | `/cases` | moderator | The report queue (`status`, `subjectType`, `limit`) |
| GET | `/cases/{id}` | moderator | A case, its reports, and held content (**audited**) |
| POST | `/cases/{id}/action` | moderator | Decide: dismiss, warn, remove_content, suspend, ban, restore |
| POST | `/content/remove` | moderator | Remove a photo, confession or message directly |
| GET | `/users/{id}` | support | Privacy-safe account summary |
| POST | `/users/{id}/action` | moderator | suspend, ban, restore |
| POST | `/entitlements/grant` | support | Grant a plan for N days |
| POST | `/entitlements/revoke` | support | Revoke live paid entitlements |
| GET | `/audit-logs` | admin | The trail (`targetType`, `limit` ≤ 100) |

## `POST /auth/login`

Body: `{ "email": "...", "code": "123456" }`

The code is verified against the account's enrolled TOTP secret, with a ±1 step
window, and the step is spent so it cannot be replayed.

Response `200`: `{ "token", "email", "role", "expiresAt" }` — and the
`cc_admin_session` cookie (httpOnly, `Secure` under TLS, `Max-Age` = the
30-minute idle timeout).

| Status | Code | When |
|---|---|---|
| 401 | `invalid_admin_credentials` | Unknown or deactivated account, or a wrong, expired or already-used code |
| 429 | `admin_sign_in_locked` | Five refusals for this address in the current 15 minutes, or twenty from this network in the current hour (`Retry-After` says how long) |

An unknown address and a wrong code get the same answer, so the endpoint does
not reveal which addresses are operators; an unknown address locks the same
way, for the same reason. Only refusals count toward the lock, and once an
address is locked even the right code waits: otherwise a guesser would only be
slowed until the window turned over. A refused code is audited as
`admin.login_refused`.

## Every write takes a reason

`CaseActionIn`, `ContentRemoveIn`, `UserActionIn`, `GrantEntitlementIn` and
`RevokeEntitlementIn` all require `reason` of 3–500 characters. It is stored
with the action in `audit_logs`, so no sanction is anonymous.

## `GET /audit-logs`

```json
[
  {
    "id": "...",
    "action": "moderation.suspend",
    "actorUserId": null,
    "actorAdminId": "...",
    "targetType": "user",
    "targetId": "...",
    "details": { "actor_label": "ops@... (moderator)" },
    "createdAt": "2026-10-17T..."
  }
]
```

`actorUserId` is set when a student caused the row, `actorAdminId` when an
operator did — they are different tables, and recording an operator in the
student column is what made every admin action fail before this pass.

## Consumer

`frontend/src/services/admin/HttpAdminService.ts`, used by
`frontend/src/admin/` (sign-in, report queue, accounts, audit trail).
