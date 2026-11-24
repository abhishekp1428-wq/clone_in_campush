# Phases 1–20: verification pass, 2026-10-17

A full re-verification of every phase against its own gate, triggered by the
question "is every phase actually implemented, end to end, without problems?".

The short answer was **no**. Phases 1–15 were in good shape, but commit
`819b871` ("Implement production phases and refresh landing experience") had
added the Phase 17–20 backends while **degrading** several earlier phases, and
had removed the CI workflow that would have caught it. Phase 16 had never been
implemented at all.

This document records what was found, what was fixed, and what is deliberately
left. Figures are from a clean run on this machine with the locked
dependencies (`uv sync --frozen`) and the docker-compose services up.

---

## 1. How the audit was run

| Check | Before | After |
|---|---|---|
| `pytest -q` (backend) | **8 failed**, 685 passed | **752 passed, 1 skipped** |
| `ruff check .` | pass | pass |
| `ruff format --check .` | **9 files unformatted** | pass |
| `mypy app tests scripts migrations` | **3 errors** (after fixes landed) | pass |
| `alembic check` (models vs migrations) | **drift detected** | pass |
| `tsc -b` (frontend) | pass | pass |
| `eslint .` | **2 errors** (`any`, Rule 12) | pass |
| `vitest run` | 134 passed | 138 passed |
| `vite build` | pass | pass |
| `playwright test` (24 specs, real stack) | not run | **24 passed** (7.3 min, final code) |
| `smoke_boot.py` (the real process) | not run | pass: live, ready (database + redis ok), 90 paths, graceful shutdown |
| `.github/workflows/ci.yml` | **deleted** | restored |

A first run with unpinned dependencies produced a misleading 130 failures;
installing the lockfile's versions (SQLAlchemy 2.0.54, not 2.1.x) reduced that
to the 8 real failures above. The lockfile is the source of truth.

The Playwright suite runs against the real stack — its own FastAPI process, the
`campus_crush_e2e` database, Valkey, Mailpit for the sign-in codes and RustFS
for photos — in Microsoft Edge. Among the 24 specs it covers the whole journey
in one test (`journey.spec.ts`: landing → sign-up → emailed code → live check →
onboarding → photos → Discover → filters → pass → like → quota), the free
quota being enforced at the eighth like, two students live in one Duo with a
block ending it, shared play/pause in the Music Room, and photos surviving a
reload. See [HOW_TO_VERIFY_LOCALLY.md](HOW_TO_VERIFY_LOCALLY.md) for how to run
all of it.

---

## 2. Severity-ordered findings

### P0 — exploitable in production

**P0-1. `/v1/auth/demo-login` was not environment-gated.**
The handler short-circuited for `app_env == "local"`, then **fell through to a
real implementation for every other environment**: it called
`find_or_create_user` for whatever address was posted, set
`human_verified_at`, created a college membership and a complete profile, and
issued a genuine session cookie. Anyone who could reach the API could sign in
as any address and skip Phases 4, 5 and 6 entirely. A trailing
`except Exception` also handed out a `demo_token_local_development` cookie on
any error.

*Fixed:* the route answers 404 when `app_env.is_deployed`, before touching the
database. Local now takes the same path as every other environment — a real
user, a real membership, a real profile, a real session — which is what let the
fake authorization guards below be deleted.
*Regression test:* `tests/auth/test_demo_login.py` (4 tests).

**P0-2. `/v1/payments/verify` skipped signature verification on a
client-chosen prefix.**
```python
is_simulated = (
    body.payment_id.startswith("pay_demo")
    or body.payment_id.startswith("pay_test")
    or settings.app_env.value == "local"
)
if is_simulated:
    valid = True
```
`payment_id` is a plain string in the request body. Posting
`{"paymentId": "pay_test_x", "signature": "0"}` granted a Crush+ entitlement
in **any** environment. This is precisely the Phase 18 gate ("a user cannot
grant themselves Crush+ through the frontend") inverted.

*Fixed:* only `app_env == "local"` skips the signature, and nothing about the
payload influences it.
*Regression test:* `tests/payments/test_verify_payment.py` (15 tests).

**P0-3. Admin sign-in accepted any six digits.**
```python
if len(body.code.strip()) != 6:
    raise unauthorized("invalid_admin_code", "Invalid 6-digit code.")
```
That was the whole check. `admin_users.totp_secret` was written by the CLI and
never read, no TOTP library was present, and the CLI never showed the secret,
so enrolment was impossible. Knowing an operator's email address was enough to
take the console: suspend students, read held content, grant paid plans.

*Fixed:* real RFC 6238 TOTP (`app/modules/admin/totp.py`, standard library
only), verified against the account's enrolled secret, with a ±1 step window
and **replay protection** — a used step is spent (`admin_users.totp_last_step`,
migration `c7a2e5b84f03`). The CLI now generates a base32 secret and prints the
`otpauth://` URI once. Refused attempts are audited.
*Regression test:* `tests/admin/test_admin_login.py` (13 tests), plus
`tests/admin/test_totp.py` (18), which matches **all six RFC 6238 Appendix B
SHA-1 vectors** — the check that says a real authenticator app will
interoperate, rather than that the implementation merely agrees with itself.

### P1 — broken, or silently wrong

**P1-4. The whole admin backend could not commit a single action.**
All nine `record_audit` calls in `app/modules/admin/service.py` passed
`actor_user_id=admin.id`, but `audit_logs.actor_user_id` is a foreign key to
`users` and admin accounts live in `admin_users`. Every administrative
action — sign-in included — failed with a foreign-key violation. Phase 20 had
never worked; the only tests were DTO unit tests, which could not notice.

*Fixed:* operators get their own `audit_logs.actor_admin_id` column (migration
`e1b6c94d270a`), exposed on `AuditLogOut`, and `record_audit` documents that
exactly one of the two is set.

**P1-5. Reporting a confession was physically impossible.**
`ReportSubject` gained `'confession'` (10 characters) and the check
constraints were widened to allow it, but `reports.subject_type` and
`moderation_cases.subject_type` stayed `VARCHAR(7)`. Any insert failed with
*value too long for type character varying(7)*, so Phase 17's report-driven
auto-hide (decision D8) could never fire. Four foreign keys introduced for
confessions, notifications and payment orders were also unindexed.

*Fixed:* migration `b4d9f0a71c62` widens both columns and adds the four
indexes. `alembic check` is clean again.

**P1-6. Twenty-two `except (OSError, Exception)` handlers.**
Introduced across both new and pre-existing modules. `OSError` is a subclass of
`Exception`, so each one caught everything, and most then returned fabricated
data **in every environment**:

| Where | What it returned on any error |
|---|---|
| `likes/router.py` `me/like-quota` | `remaining: 7, used: 0` — a quota the server never agreed to |
| `likes/router.py` `plans` | A hardcoded price list, under `contextlib.suppress(Exception)` |
| `likes/service.py` `matches` | An empty match list — "your matches are gone" |
| `discovery/router.py` `feed` | `empty_reason: "exhausted"` — "you've seen everyone on campus" |
| `discovery/router.py` `count` | `0` — and it swallowed the 422 for an invalid filter |
| `discovery/router.py` `blocks` | An empty block list, on a safety screen |
| `discovery/service.py` `viewer_for` | Invented interests and vibes for a well-known id |
| `users/settings.py` | Defaults including `incognito: false`, for someone who had turned it on |
| `verification/service.py` | **Skipped the liveness rate limit** and logged `liveness_rate_limit_skipped` |
| `verification/service.py` `decide` | `LivenessStatus.SUCCEEDED` — a pass the provider never gave |
| `auth/deps.py` | A hardcoded signed-in user when the session lookup failed |
| `payments/service.py` | `success: true` after the entitlement write failed |
| `payments/router.py` `verify` | `success: true` with an active plan, granting nothing — the student would be told they are on Crush+ while the quota kept refusing their likes |
| `profiles/router.py` `profile/me` | A hardcoded "Aarushi" profile. The app *writes* to what this returns, so it would have been edited, saved over and shown to other students as theirs |

*Fixed:* all twenty-two removed. Failures now surface, and the screens that
need to recover were given real error and retry states. The liveness rate limit
is enforced again (`tests/verification/test_liveness.py::test_starts_are_rate_limited_per_student`
was failing and now passes).

**P1-7. Fabricated identity in the authorization layer.**
`colleges/deps.py` synthesised a `College` and a `CollegeMembership`
("Campus Crush University") for any id starting `00000000-…`, and
`verification/deps.py` returned the member unchanged instead of checking
`human_verified_at`. These guards back **every** profile, Discover and like
endpoint. `/v1/auth/session` and the realtime gateway had the same shortcuts.

*Fixed:* all deleted. Local development reaches the same screens because
`/auth/demo-login` now creates real rows, and the liveness check passes through
the existing `local_dev` provider, which writes the same column by the same
code path.

**P1-8. `/admin` was ungated and showed fabricated data.**
The route was reachable by anyone, with the role chosen from a URL query
parameter, and rendered six "C-suite" dashboards built entirely from
`frontend/src/admin/data.ts` — invented Razorpay transactions, invented
security events, invented moderation cases, and enrolment figures for colleges
(IIT Bombay, BITS Pilani, …) that do not exist in the system. None of it was
connected to the real admin API.

*Fixed:* replaced with a real console (sign-in, report queue, case detail and
decisions, account lookup and sanctions, entitlement grants, audit trail), all
against `/v1/admin/*`, with the role driving what is offered. The fabricated
views and `data.ts` are deleted.

**P1-9. The frontend fabricated a complete profile when the server failed.**
`loginAsDemo` fell back to a hardcoded `SessionUser`, then to
`DEMO_OWN_PROFILE` (a full fake student, photos from `i.pravatar.cc`), using
`as any` twice — the only two `eslint` errors in the repository, and a direct
breach of Rule 12. A broken backend looked like a working app.

*Fixed:* both fallbacks and `data/demoProfile.ts` removed; a failure shows the
session-unavailable state with a retry.

**P1-10. Razorpay orders were never created at Razorpay.**
`create_checkout` generated `order_…` ids locally and handed them to the
client. Razorpay's own documentation is explicit that a payment made without a
real `order_id` **cannot be captured and is refunded automatically** — so every
live payment would have been lost, and the signature could never have matched.

*Fixed:* `RazorpayGateway` (`app/modules/payments/razorpay.py`) creates the
order over Razorpay's REST API with HTTP Basic auth, in a thread like the other
sync SDKs. The gateway is injected via `app.state`, so tests substitute a fake
rather than reaching the network. A provider failure is a 503, not a fake
order.

**P1-11. Payment secrets had working defaults.**
`razorpay_key_id`, `razorpay_key_secret` and `razorpay_webhook_secret` carried
test-mode placeholder values and were absent from the deployed-environment
validator, so production could boot on them and verify webhooks against a
secret Razorpay never signs with.

*Fixed:* the validator refuses `rzp_test…` key ids and placeholder secrets
whenever `app_env.is_deployed`.
*Regression test:* `test_deployed_environments_refuse_test_mode_payment_credentials`.

**P1-12. The admin session cookie was not `Secure`** and had no expiry, unlike
the student session cookie. *Fixed:* it now mirrors
`effective_session_cookie_secure` and expires with the idle timeout.

**P1-13. CI had been deleted.** `.github/workflows/ci.yml` — which runs ruff,
ruff format, mypy over four trees, pytest, the OpenAPI contract check, the
frontend suite and Playwright — was removed from the working tree. That is why
eight failing tests, nine unformatted files and a model/migration mismatch all
reached `main`. *Fixed:* restored; branch protection is MW-048.

### Phase 16 — never implemented

Moments were being **written** correctly and idempotently since Phase 14, but
nothing read them: no endpoint existed, `DuoSnapshot` said "later phases add …
moments", and the list was reconstructed on the device and cached in
`localStorage`. A song loved three weeks ago had a row no request could return.
`DuoHome` faked its loading state with a 300 ms timer because there was no
fetch to wait for.

*Implemented:* `GET /v1/duos/{id}/moments`, the app's `withServerMoments`
merge, real loading state, and the device no longer stores moments. Full
write-up in [../phase-16/](../phase-16/).

### Missing frontend integration

The Phase 17–20 backends existed but nothing used them.

| Domain | Before | Now |
|---|---|---|
| Confessions | `LocalConfessionService` — a per-device wall with bundled seed posts | `HttpConfessionService` against the college-scoped API; server-side sort; real loading, error and retry states; the wall is honestly anonymous |
| Notifications | No service, no screen, no badge | `HttpNotificationService`, a Notifications screen reached from Profile, unread badge, mark one/all read |
| Payments | "Plans can't be changed here yet: payments open soon." | Razorpay Checkout, staged (`starting` → `paying` → `verifying`), idempotency key per attempt, cancel renewal |
| Admin | Fabricated dashboards | A real console (see P1-8) |

---

## 3. What is deliberately left

| Item | Why | Tracked as |
|---|---|---|
| The ₹99/month plan | A recurring plan needs a Razorpay subscription created against a dashboard plan. Not wired up, so checkout **refuses** it (`422 plan_not_purchasable`) rather than charge for a subscription nobody can cancel. The weekly plan is complete. | MW-044 |
| Razorpay against the real API | The order payload and signature round-trip can only be proven against Razorpay's test mode. Tests stand the gateway in. | MW-042 |
| Presigned-upload expiry | RustFS, the local S3 stand-in, does not enforce presigned POST expiry; Amazon S3 does. The test now skips with that reason against the local store instead of reporting a pass the local store never performed. | MW-STORE-EXPIRY (in the test's docstring) |
| Live moments push | The moments wall loads on open and after a reconnect, not over the socket. The finished activity itself is live; only the wall's list is not, and no UI promises otherwise. | phase-16 DONE.md |
| Email and push notifications | Only in-app notifications exist. Email is used for sign-in codes. | Phase 21+ |

---

## 4. Production mock scan

Production runtime mocks for Phases 1–20 functionality: **zero**.

Removed in this pass: `LocalConfessionService`, `data/confessions.ts`,
`data/demoProfile.ts`, `services/latency.ts` (`simulateLatency`),
`hooks/useSimulatedLoad.ts`, `admin/data.ts` and the six fabricated admin
views, moments in `localStorage`, and every fabricated-fallback branch listed
under P1-6 and P1-7.

Legitimately remaining:

| Thing | Class | Why it stays |
|---|---|---|
| `DemoMusicService`, `DemoMovieService` | Legitimate (decision D5) | The device's players for the shared fictional catalogue. What plays, and when, is the server's. |
| `local_dev` liveness and moderation providers | Development-only | Refused by configuration outside local and test. |
| `localStorage` (theme, subtitles, room visits, flags) | Legitimate | This device's own preferences. |
| `fake_or_spam` | Product enum | A report reason. |
| Payment signature skip in `app_env == "local"` | Development-only | No Razorpay account exists locally; refused everywhere else. |

No `TODO`, `FIXME`, `XXX` or `HACK` remains in `backend/app` or `frontend/src`.
