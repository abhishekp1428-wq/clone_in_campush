# Phase 20 (Admin & Moderation Console): Done

Re-checked on 2026-10-17. The README claimed COMPLETE; verification found the
phase **non-functional**, and this records the corrected position.

## What the re-check found

| Finding | Severity |
|---|---|
| Admin sign-in accepted **any** six digits. `admin_users.totp_secret` was written by the CLI and never read; no TOTP implementation existed; the CLI never showed the secret, so enrolment was impossible. Knowing an operator's email address was enough to take the console | **P0** |
| **Every** administrative action failed on a foreign key. All nine `record_audit` calls passed `actor_user_id=admin.id`, but that column references `users` and admin accounts live in `admin_users`. Sign-in, case decisions, content removal, suspensions and entitlement grants could not commit at all | **P1** |
| The `/admin` route was reachable by anyone, with the role taken from a URL query parameter | **P1** |
| The console rendered six "C-suite" dashboards built entirely from `frontend/src/admin/data.ts`: invented Razorpay transactions, invented security events, invented moderation cases, and enrolment figures for colleges that do not exist in the system. Nothing was connected to the real admin API | **P1** |
| The admin session cookie had no `Secure` flag and no expiry | **P1** |
| No API-level tests. `test_admin_security.py` was eight DTO unit tests, which is why the two defects above went unnoticed | **P1** |

## The 22 conditions, after the fixes

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done, and now able to commit: real TOTP (`admin/totp.py`), operator audit column |
| 2 | Database persistence | Done: `admin_users`, `admin_sessions`, `audit_logs.actor_admin_id` (migrations `c7a2e5b84f03`, `e1b6c94d270a`) |
| 3 | API contract | Done: 12 routes under `/v1/admin`, in OpenAPI |
| 4 | Frontend integration real | Done: the console reads and writes only `/v1/admin/*` |
| 5 | Realtime | Not required |
| 6 | Authentication | Done: allow-listed address + TOTP; own `cc_admin_session` httpOnly cookie, or a Bearer token; sha256-hashed, 30-minute idle timeout. Narrower than D11 as drafted (no emailed code) — see [SECURITY.md](SECURITY.md) |
| 7 | Authorization | Done: `support` < `moderator` < `admin`, checked server-side on every route |
| 8 | Validation | Done: a reason of 3–500 characters is required for every sanction and grant |
| 9 | Error states | Done: the console shows refusals, including `403 insufficient_permissions` |
| 10 | Loading states | Done, per panel |
| 11 | Empty states | Done: an empty queue reads as "nothing is waiting", not as a failure |
| 12 | Retry | Done, per panel |
| 13 | Race conditions | A closed case stays closed; a new report opens another |
| 14 | Idempotency | Sanctions are state transitions, so a repeat is a no-op; a TOTP step cannot be replayed |
| 15 | Automated tests | Done: 13 API/security, 18 TOTP (incl. all six RFC 6238 vectors), 8 DTO ([TESTING.md](TESTING.md)) |
| 16 | Regression | Done |
| 17 | Security review | Done: [SECURITY.md](SECURITY.md) |
| 18 | Production mocks removed | Done: `admin/data.ts` and the six fabricated views are deleted |
| 19 | Documentation | Done: this folder |
| 20 | Manual setup | Done: MW-046, MW-047 in [../phase-11-20/MANUAL_WORK_FINAL.md](../phase-11-20/MANUAL_WORK_FINAL.md) |
| 21 | No critical TODO | None |
| 22 | Build/typecheck/lint/test | Done |

## Phase 20 gate

- **Operational controls exist** and work: the report queue, case decisions,
  content removal, suspend/ban/restore, entitlement grants, the audit trail.
- **Sensitive actions are auditable.** Every action records the operator, the
  target and the written reason. Opening held content on a case is itself
  recorded.
- **Normal users cannot access admin resources.** A student's session gets 401
  on every `/v1/admin/*` route
  (`test_a_student_session_is_not_an_admin_session`).
- **Role boundaries are enforced** by the server, not by what the console
  offers (`test_support_cannot_act_on_a_moderation_case`).

**Status: COMPLETE.** MW-046 (enrolling operators) and MW-047 (network
exposure) are operational steps, not code.

## Deliberate scope

The console covers what the Phase 20 brief asks for: users, verification state,
reports, moderation, account restrictions, subscriptions/entitlements and audit
logs. It is not a business-metrics dashboard. The deleted views promised MRR,
campus penetration and funnel conversion, none of which the system measures;
rebuilding them would mean either inventing the numbers again or building an
analytics pipeline that no phase asked for.
