# Phase 20: Admin & Moderation Console

**Status: COMPLETE** — re-verified 2026-10-17.
Roadmap Phase 20; Prompt "Phase 20 Admin & Moderation Console" (`AD1`–`AD8`, Decision D11).

> The 2026-10-17 verification found the console **non-functional**: sign-in
> accepted any six digits (**P0**), and every administrative action failed on a
> foreign key because operators were recorded in a column that references
> `users`. The `/admin` route was also ungated and showed entirely fabricated
> data. All fixed; see [DONE.md](DONE.md).

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal
Provide a secure, least-privilege, standalone administration and moderation console that operates outside student session contexts. Ensure non-engineers can safely resolve report queues, inspect held content, enforce sanctions, and manage entitlements with full audit logging.

---

## Role-Based Access Control (Decision D11)

| Role | Permissions & Scope |
|---|---|
| `support` | View users (without sensitive/private text), view case summaries, grant/revoke compensations. |
| `moderator` | All `support` abilities plus: review moderation case queue, decrypt held content attached to a case, execute moderation actions (dismiss, warn, remove content, suspend, ban). |
| `admin` | Full system privileges: manage admin accounts, revoke sessions, configure colleges/domains, manage subscriptions and refunds. |

---

## Security Architecture

1. **Complete Separation from Student Accounts**:
   - Admin accounts are stored in `admin_users` (not `users`).
   - Admin routes are mounted under `/v1/admin` and reject student cookies or bearer tokens with 401/403.
   - Admin authentication uses email + TOTP / OTP verification with 2FA secret management.

2. **Session Security & Sliding Idle Timeout**:
   - Stored in `admin_sessions` with SHA-256 hashed session tokens.
   - Sessions carry a strict 30-minute idle timeout (`ADMIN_SESSION_IDLE_MINUTES = 30`), refreshed on every valid request.

3. **Held Content & Private Data Access Rules**:
   - Red flags, unrevealed answers, and Duo messages are encrypted at rest with AES-GCM (`field_cipher`).
   - Decrypted held content is only accessible when explicitly attached to an open moderation case.
   - Every inspection of held content writes a tamper-evident entry to `audit_logs`.

4. **Sanction Enforcement**:
   - Imposing `suspend` or `ban` immediately invalidates all active student sessions for that user in `sessions`, disconnecting sockets and revoking auth tokens.

5. **CLI Account Provisioning**:
   - Admin accounts cannot self-register; they are created and managed via the server CLI:
     ```bash
     python -m app.cli admin create --email mod@campuscrush.local --role moderator
     python -m app.cli admin list
     python -m app.cli admin revoke --email mod@campuscrush.local
     ```

---

## Database Schema (Migration `f7c1d3e8a2b5`)

### `admin_users` Table
- `id`: UUID (Primary Key)
- `email`: VARCHAR(320) (Unique, Index)
- `role`: `admin_role` Enum (`support`, `moderator`, `admin`)
- `totp_secret`: VARCHAR(64)
- `is_active`: BOOLEAN DEFAULT `true`
- `last_login_at`: TIMESTAMPTZ (Nullable)
- `created_at`, `updated_at`: TIMESTAMPTZ

### `admin_sessions` Table
- `id`: UUID (Primary Key)
- `admin_id`: UUID (FK `admin_users.id`, ON DELETE CASCADE, Index)
- `token_hash`: VARCHAR(64) (Unique, Index)
- `expires_at`: TIMESTAMPTZ
- `last_seen_at`: TIMESTAMPTZ
- `created_at`: TIMESTAMPTZ

---

## API Endpoints (`/v1/admin`)

| Method | Path | Summary | Minimum Role | Response |
|---|---|---|---|---|
| `POST` | `/v1/admin/auth/login` | Initiate admin login (sends auth code) | Public | 200 `{"message": "code_sent"}` |
| `POST` | `/v1/admin/auth/verify` | Verify email OTP & TOTP to establish session | Public | 200 `AdminLoginOut` |
| `POST` | `/v1/admin/auth/logout` | Revoke current admin session | Current Admin | 204 No Content |
| `GET` | `/v1/admin/me` | Current authenticated admin profile | Current Admin | 200 `AdminMeOut` |
| `GET` | `/v1/admin/cases` | Moderation cases queue (`status=open\|closed`) | `support` | 200 `list[CaseSummaryOut]` |
| `GET` | `/v1/admin/cases/{id}` | Inspect case, reports, and decrypted held content | `moderator` | 200 `CaseDetailOut` |
| `POST` | `/v1/admin/cases/{id}/action`| Resolve case (dismiss, warn, remove, suspend, ban) | `moderator` | 200 `CaseSummaryOut` |
| `POST` | `/v1/admin/content/remove` | Direct content removal (photo, confession, message) | `moderator` | 200 `{"status": "removed"}` |
| `GET` | `/v1/admin/users/{id}` | View non-private student summary & reports count | `support` | 200 `UserSummaryOut` |
| `POST` | `/v1/admin/users/{id}/action` | Suspend, ban, or restore student account | `moderator` | 200 `{"status": "updated"}` |
| `POST` | `/v1/admin/entitlements/grant`| Grant compensation plan access | `support` | 200 `{"status": "granted"}` |
| `POST` | `/v1/admin/entitlements/revoke`| Revoke plan access | `support` | 200 `{"status": "revoked"}` |
| `GET` | `/v1/admin/audit-logs` | Query audit trail entries with filters | `support` | 200 `list[AuditLogOut]` |

---

## Testing

- Unit tests in `backend/tests/admin/test_admin_security.py`:
  - Verifies role hierarchy: `admin` passes all checks; `moderator` passes moderator/support checks; `support` fails moderation/admin checks.
  - Tests schema validation for action reasons, lengths, and valid targets.
  - Validates session token hashing and 30-minute idle sliding expiration logic.
