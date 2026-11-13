# Open items

Known problems that are understood but not yet fixed. Each one says what is
wrong, what it blocks, and what fixing it involves — so it can be picked up
cold.

---

## 1. ~~Crush+ (₹99/month) cannot be bought~~ — fixed

**Status:** fixed 2026-11-08 by option 2 below. Crush+ is one payment for 30 days
with 40 swaps (and unlimited chat and rooms), bought through a Razorpay order
exactly like Crush. Nothing renews, so there is nothing to cancel; a student buys
again when it ends, and every purchase starts a fresh allowance at once.
Auto-renewing billing (option 1) is still possible later; the history below
explains what it would take.

**Status before:** blocked on unfinished payment work. Raised 2026-10-29.

**What happens.** Crush+ appears on the Plan screen, reads correctly, and an
operator can grant it (`python -m app.cli plans grant`). A student cannot buy
it. `POST /v1/payments/verify` refuses with:

```
subscription_verification_unavailable
"Subscription verification is not available yet."
```

**Why.** `app/modules/payments/service.py` sends monthly plans down Razorpay's
**subscription** path (`is_subscription = plan.period == PlanPeriod.MONTH`),
and that path was deliberately left unfinished — `verify_payment` rejects any
request carrying a `subscription_id` rather than treat a subscription signature
as proof that an order was captured. Weekly plans are one-time orders and work
today, which is why **Crush (₹49/week) is buyable and Crush+ is not**.

The app already tells the truth about this: `frontend/src/config/plans.ts`
marks Crush+ `purchasable: false`, so the Plan screen says monthly billing
isn't open instead of opening a checkout that would be refused.

**What fixing it needs.** One of:

1. **Wire up subscriptions** (what the code intends). A Razorpay subscription
   needs a plan created in their dashboard, then `verify_subscription_signature`
   — already written and tested in `razorpay.py`, just not called — plus the
   lifecycle a recurring charge implies: renewal webhooks, cancellation, failed
   payments, and a way for a student to stop paying. This is the larger piece.
2. **Sell Crush+ as a one-time 30-day order** instead of a recurring
   subscription. Change which plans take the subscription path so a month is
   just a longer order, and `_period_duration` already returns 30 days for it.
   Much smaller, and common for student apps in India — but it does not
   auto-renew, so revenue depends on people coming back to pay again.

**Do not** quietly make Crush+ weekly to dodge this. ₹99 was chosen as a
monthly price; at a week it is a different product.

**Where to look:** `backend/app/modules/payments/service.py` (the
`is_subscription` branch and `verify_payment`), `backend/app/modules/payments/razorpay.py`
(`verify_subscription_signature`), `frontend/src/config/plans.ts`.

---

## 2. ~~`ruff format` wants to reformat three payments files~~ — fixed

**Status:** fixed. `ruff format --check` passes on the whole backend (292 files,
checked 2026-11-08). The history below is kept for context.

**Status before:** left alone deliberately. Raised 2026-10-24.

`app/core/origin.py` was fixed, but `app/modules/payments/razorpay.py`,
`service.py` and `tests/payments/test_verify_payment.py` are still unformatted
after commit `ab8d938`. Running `ruff format` on them is a whitespace-only
change, but they are files the Razorpay work is actively in, so reformatting
them now would mostly create conflicts. Worth doing once that work lands.

---

## 3. ~~`origin.py` only allows a fixed list of localhost ports~~ — fixed

**Status:** fixed 2026-10-29, after it bit a real sign-out.

ab8d938 narrowed the local-development origin allowance from "any
`http://localhost:` port" to a fixed list. Because `require_trusted_origin`
only runs on unsafe methods, the symptom was horrible to read: the app browsed
perfectly and then refused to **log out** with "You can't do that." Vite had
fallen back to `:5174` because something else held `:5173`, and `:5174` was not
on the list.

Local development now accepts any loopback origin (`localhost` or `127.0.0.1`,
any port, http or https). Deployed environments are unchanged: they still
require the origin to be in `CORS_ALLOWED_ORIGINS`.

Still worth knowing for deployments: a container whose public origin is not in
`CORS_ALLOWED_ORIGINS` will refuse every POST the same way. Serving the
production build on `:4173` behind a proxy produced exactly that, two
`403 Forbidden`s during sign-in.

---

## 4. Docker Desktop does not stay running on this machine

**Status:** environment, not code. Raised 2026-10-29.

Docker Desktop has stopped on its own several times mid-session, which takes
PostgreSQL, Valkey and the object store with it — so the API starts
failing with `connection refused` and `git`-unrelated test runs die partway.
Set Docker Desktop to start at login and stay running, otherwise every session
begins by restarting it.

---

## 5. Event-driven tests are flaky (2–3 per full-suite run)

**Status:** pre-existing, cause not fully found. Investigated 2026-10-29,
narrowed 2026-11-03.

`tests/realtime/` fails 2–3 tests on most runs, a different set each time,
always a timeout waiting for an event that never arrived. Verified pre-existing
by stashing all current work and re-running: the same rate, so it is not
something recently introduced.

**What was ruled out:**

- *The dispatcher polling.* Committing a transaction that emitted events wakes
  the dispatcher through an `after_commit` hook (`infra/outbox.py`), so
  dispatch starts immediately rather than waiting for `POLL_SECONDS`. Tests run
  it by hand anyway (`outbox_worker: "external"`).
- *Connect-then-ready ordering.* `gateway.py` registers the connection with the
  hub **before** sending `ready`, so there is no window where a client is told
  it is connected but cannot receive.
- *A backlog racing the event under test.* Draining the outbox before opening a
  socket made some cases stable but not all.

**What was found and fixed along the way** (see the commit for the hub):

- **No resync after a lost subscription.** Valkey pub/sub keeps nothing, so
  anything published while an instance is unsubscribed is gone — and the outbox
  has already marked it delivered. The WebSockets stay open through that, so
  the app sat there looking fine while quietly missing events. Re-subscribing
  now sends `ready` again, which the app already treats as "read everything
  again".
- **`subscribe()` returning before Valkey confirms.** The hub set `_subscribed`
  as soon as the command was *sent*. Anything published in the window before
  Valkey registered the subscriber was dropped. It now waits for the
  subscription confirmation.

Both are real production fixes. Neither removed the test flakiness, which
suggests the remaining cause is in the test harness — most likely shared state
between app instances across tests (the outbox table and the one pub/sub
channel are shared, and each test builds a new app). Worth another look with
fresh eyes; the failures are timeouts, meaning events are genuinely lost, not
merely slow.

### It is not confined to `tests/realtime/`, and it reproduces in 2 minutes

Found 2026-11-03. `tests/outbox/` and `tests/discovery/` fail the same way in a
full run. They are outside `tests/realtime/` but share its one dependency: they
wait on an event travelling through the outbox table and the single pub/sub
channel.

**Do not spend 23 minutes on the full suite to see this.** It reproduces with:

```bash
python -m pytest tests/outbox -q                  # 9 passed — always
python -m pytest tests/outbox tests/realtime -q   # 8-10 failed
```

`tests/outbox/` passes alone every time and fails only once the realtime tests
run beside it. That is shared state, not a defect in either module.

**Measured rate** (same command, same machine, 2026-11-03):

| Tree | Result |
|---|---|
| with that day's config/deployment work | 10 failed, 31 passed |
| same work stashed, clean `HEAD` | 8 failed, 33 passed |

A different set of tests each time, at the same rate on both trees — which is
how that day's work was cleared of having caused it. Use this comparison, not
intuition, before blaming a change: stash it and run the two-minute reproducer
twice.

Whoever picks this up should start by giving each test its own pub/sub channel
and its own outbox scope.

**Do not** paper over this with retries or longer timeouts until the cause is
known: a lost event in a test is the same bug as a lost message on a phone.

---

## 6. ~~The Android app trusts a free subdomain~~ — fixed

**Status:** fixed 2026-11-07. The site, the API and the app moved from
`campuscrush.duckdns.org` to **`campuscrush.cc`**, a domain the company owns (GoDaddy),
and the APK from 1.3 opens it.

**What's left.** Whoever controls the GoDaddy account controls the app, so keep
two-step verification on it and the domain locked. Old APKs (1.0 to 1.2) still name
the DuckDNS address. The `campuscrush` subdomain was deleted at duckdns.org on
2026-11-14, once no phone held an old build (verified: the name no longer
resolves). It could not be released earlier, or someone could have claimed it
and those apps would open their site.

**Also before launch.**

- Back up the signing key in `C:\Users\abhay\.campus-crush\` somewhere offline. It's
  on one laptop, and if it's lost, nobody can ever receive an update to the app.
- Plan for Google's developer verification. It's already enforced in four countries and
  planned worldwide in 2027 with no firm date for India. Apps from unverified developers
  will need an advanced flow to install, so register before it arrives, or ship on the
  Play Store.
- Android and Play Protect warn about any app from outside the Play Store. That can't
  be switched off from our side; only a Play Store listing removes it.

## 7. A refund doesn't end the plan it paid for

Found 2026-11-07 while fixing the Razorpay webhook. The webhook grants a plan on
`payment.captured` (and `order.paid`), and nothing handles `refund.processed`, so
a payment refunded from the Razorpay dashboard leaves the student's plan running
until it expires (7 days for Crush). `PaymentStatus.REFUNDED` exists in the
schema but nothing sets it.

This is a policy choice, not a bug fix, so nothing was changed:

1. **Refund ends the plan now.** Subscribe the webhook to `refund.processed`, mark
   the order refunded and revoke its entitlement. Simple and strict.
2. **Refund lets the plan run out.** Today's behaviour; write it in the refund
   policy so support answers it the same way every time.

**Decided 2026-11-08: there are no refunds** (option 2). A paid plan runs to the
end of the period it was bought for. If a payment is ever refunded by hand from
the Razorpay dashboard, an operator ends the plan with
`python -m app.cli plans revoke --email …`. Write "no refunds" into the terms when
the legal pages are done.
