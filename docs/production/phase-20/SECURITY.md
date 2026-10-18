# Phase 20 security (admin console)

The console can suspend a student, read content held on a case and grant a paid
plan. It is the highest-value target in the system, so it is kept entirely
separate from student authentication.

## The second factor is real

Sign-in needs an allow-listed operator address **and** a code from that
account's enrolled authenticator.

To be precise about scope: decision D11 was written as "email code plus TOTP",
and **no code is emailed**. The address identifies the account; TOTP is the
factor. That is narrower than the decision as drafted, and deliberately so —
see the note in
[../phase-11-20/DECISIONS.md](../phase-11-20/DECISIONS.md). Before this pass
neither existed.

What it was:

```python
if len(body.code.strip()) != 6:
    raise unauthorized("invalid_admin_code", "Invalid 6-digit code.")
```

That was the entire check. `totp_secret` was stored and never read, no TOTP
code existed anywhere in the repository, and the CLI never displayed the secret
so no one could have enrolled. Knowing an operator's email address was enough.

What it is: RFC 6238 TOTP in `app/modules/admin/totp.py`, on the standard
library (`hmac`, `hashlib`, `base64`, `struct`) rather than a new dependency.

- SHA-1, 6 digits, 30-second period — what every authenticator app assumes.
- A ±1 step window, for clock drift and for typing a code as it rolls over.
- `hmac.compare_digest`, so a partially-correct guess cannot be found by
  timing.
- **Replay protection**: the step a code belonged to is spent
  (`admin_users.totp_last_step`), so watching an operator type a code does not
  leave it usable for the rest of its window.
- A refused attempt is audited as `admin.login_refused`.

Covered by `test_a_guessed_six_digit_code_is_refused`,
`test_a_code_from_another_secret_is_refused`, `test_an_expired_code_is_refused`
and `test_a_code_cannot_be_used_twice`.

## Sessions

- Their own cookie name, `cc_admin_session` — never the student's `cc_session`.
- The token is random 32 bytes; only its sha256 is stored, so a database read
  does not yield a usable session.
- 30-minute **idle** timeout, slid forward on activity.
- `httpOnly`, `SameSite=Lax`, `Secure` wherever the site is served over TLS
  (it had no `Secure` flag and no expiry before this pass), and `Max-Age` equal
  to the idle timeout.

## The student boundary

A student's session carries no admin authority at all: `get_current_admin`
reads only `cc_admin_session` or an `Authorization: Bearer` header, so a
signed-in student gets 401 on every admin route. Held by
`test_a_student_session_is_not_an_admin_session` across `/me`, `/cases` and
`/audit-logs`.

The reverse also holds: an admin session is not a student session, so an
operator cannot use the console's credential to browse Discover or read a Duo.

## Least privilege (decision D11)

| Role | May |
|---|---|
| `support` | Read a privacy-safe user summary and case summaries; grant and revoke plans |
| `moderator` | …plus read held content on a case, decide cases, remove content |
| `admin` | …plus the audit trail and operator management |

Enforced by `RequireSupportOrAbove` / `RequireModerator` / `RequireAdminOnly`
on the routes. The console also hides what a role cannot do, but that is
convenience: the server refuses regardless, which
`test_support_cannot_act_on_a_moderation_case` asserts by calling the route
directly with a `support` token.

## What an operator can see

`UserSummaryOut` is deliberately narrow: account id, address, status,
verification state, college name, join date and the number of reports against
them. It carries **no** profile text, **no** photos, and **no** private red
flags — the Phase 7 privacy rule holds for operators too.

Content held on a case is reachable only by a `moderator` or `admin`, only
through that case, and **opening it is itself audited**, so reading a private
message is an act with a name against it.

## The audit trail

Every administrative action writes a row: the operator, the action, the target,
the written reason (3–500 characters, required) and the request id.

Before this pass none of them could: all nine calls recorded the operator in
`audit_logs.actor_user_id`, which is a foreign key to `users`, so every action
failed with a foreign-key violation. Operators now have their own
`actor_admin_id` column, which also means the trail can be filtered by who
worked a case.

The trail is append-only and holds no secrets and no private content.

## Residual risk, and what covers it

| Risk | Mitigation |
|---|---|
| Brute-forcing TOTP (1 in 10^6 per attempt, ×3 steps) | MW-047: a WAF rate-based rule on `/v1/admin/auth/login`. Refusals are audited, so a burst is visible |
| The sign-in form exposed to the internet | MW-047: restrict `/admin*` by IP, or a separate distribution |
| A lost or copied TOTP secret | `admin revoke` disables the account at once; the secret is shown once and is not recoverable |
| An operator acting outside policy | Not a technical control. MW-035 names who may act and what earns each sanction; the trail makes it reviewable |
