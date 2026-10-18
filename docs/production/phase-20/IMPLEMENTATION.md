# Phase 20 implementation (admin console)

## Backend changes in this pass

| File | Change |
|---|---|
| `admin/totp.py` | **New.** RFC 6238 TOTP on the standard library: `generate_secret`, `code_at`, `verify` (±1 step, constant-time, `after_step` for replay protection), `provisioning_uri`. |
| `admin/service.py` | `login_admin` verifies the code against the enrolled secret and spends the step; refusals are audited; all nine audit calls moved to `actor_admin_id`. |
| `admin/router.py` | The session cookie gets `Secure` and `Max-Age`. |
| `admin/schemas.py` | `AuditLogOut.actor_admin_id`. |
| `db/models/admin.py` | `totp_last_step`. |
| `db/models/audit.py` | `actor_admin_id` + its index. |
| `core/audit.py` | `record_audit(..., actor_admin_id=...)`, documented as exactly one of the two. |
| `cli.py` | `admin create` generates a **base32** secret (was hex, which authenticator apps cannot read) and prints the `otpauth://` URI once. |

Migrations: `c7a2e5b84f03` (`totp_last_step`), `e1b6c94d270a`
(`audit_logs.actor_admin_id`).

## Why TOTP without a dependency

RFC 6238 is about thirty lines of arithmetic over `hmac` and `struct`. Adding
`pyotp` to carry that, in a service where every dependency is a supply-chain
surface, was not worth it. The implementation is in one file with the
parameters named, and the tests generate codes through the same `code_at` the
server verifies with.

The one thing that cannot prove: that our parameters match what a real
authenticator app produces. Enrolling one account once (MW-046) settles it, and
the parameters are the RFC defaults every app assumes.

## Why operators needed their own audit column

`audit_logs.actor_user_id` is `ForeignKey("users.id")`. An `AdminUser` id is
not in `users`, so `record_audit(actor_user_id=admin.id)` violated the
constraint and the whole transaction failed — sign-in included. The options
were:

1. Drop the foreign key. Rejected: it is what keeps the trail pointing at real
   accounts.
2. Put the operator in `details` and leave the actor null. Rejected: the trail
   could then not be filtered or joined by operator, which is most of what it
   is for.
3. Give operators their own nullable column. Chosen.

## Frontend

The six fabricated "C-suite" dashboards and `admin/data.ts` are deleted. In
their place:

| File | Purpose |
|---|---|
| `services/admin/AdminService.ts` | The interface, plus `ROLE_ABILITIES` mirroring the server's checks |
| `services/admin/HttpAdminService.ts` | The implementation. The session is the httpOnly cookie, so no token is kept in the page |
| `admin/AdminPortal.tsx` | The shell: restores the session, or shows sign-in; nav filtered by role |
| `admin/AdminLogin.tsx` | Address + 6-digit code |
| `admin/sections/CaseQueue.tsx` | The queue, a case, and the decision form (moderator and above) |
| `admin/sections/Accounts.tsx` | Account lookup, sanctions, entitlement grants |
| `admin/sections/AuditTrail.tsx` | The trail (admin only) |
| `admin/components/Primitives.tsx` | Panel, field, button, and the loading/failed/empty trio |

`signIn` posts the credentials and then reads `/me` back through the session it
established, so the console shows the role the server will actually enforce
rather than one inferred from the sign-in response.

Each panel has its own loading, error-with-retry and empty states, because each
one is a separate request that can fail on its own.

## What was not rebuilt

The deleted views promised MRR, campus penetration, funnel conversion and a
live security feed. The system measures none of those. Rebuilding them would
mean inventing the numbers again, or building an analytics pipeline no phase
asked for. The console covers what Phase 20 specifies: users, verification,
reports, moderation, restrictions, subscriptions and audit logs.
