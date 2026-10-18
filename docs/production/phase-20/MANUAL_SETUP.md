# Phase 20 manual setup (admin console)

Full entries, with verification steps, are in
[../phase-11-20/MANUAL_WORK_FINAL.md](../phase-11-20/MANUAL_WORK_FINAL.md).

| ID | Task | Blocks |
|---|---|---|
| MW-046 | Create operator accounts and enrol each authenticator | The console |
| MW-047 | Restrict `/admin` exposure, and rate-limit the sign-in | Production launch |
| MW-035 | Name who may act, and write the sanction policy | Production |

## Creating an operator

Run the CLI as a one-off ECS task with the API's task definition and database
secret:

```
python -m app.cli admin create --email <person>@<domain> --role moderator
```

Roles, least first: `support`, `moderator`, `admin`.

The command prints the TOTP secret and an `otpauth://` URI **once**. The person
scans it into an authenticator app immediately. It is not recoverable — a lost
secret means `admin revoke` and a new account.

```
python -m app.cli admin list                     # who exists, and their role
python -m app.cli admin revoke --email <address>  # disable at once
```

## Verify after setup

1. Each operator signs in at `/admin` with their own code.
2. A `support` account tries to decide a case → `403 insufficient_permissions`.
3. After any action, the Audit trail (an `admin` account) shows it against
   that operator, with the reason.
4. A student's own session gets 401 on `/v1/admin/*`.
5. Repeated bad codes start returning 429 once MW-047's rule is in place.

## No new environment variables

The console needs none. It uses the same database and the same
`cc_admin_session` cookie settings derived from `APP_ENV`.
