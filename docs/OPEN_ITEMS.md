# Open items

Known problems that are understood but not yet fixed. Each one says what is
wrong, what it blocks, and what fixing it involves — so it can be picked up
cold.

---

## 1. Crush+ (₹99/month) cannot be bought

**Status:** blocked on unfinished payment work. Raised 2026-10-29.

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

## 2. `ruff format` wants to reformat three payments files

**Status:** left alone deliberately. Raised 2026-10-24.

`app/core/origin.py` was fixed, but `app/modules/payments/razorpay.py`,
`service.py` and `tests/payments/test_verify_payment.py` are still unformatted
after commit `ab8d938`. Running `ruff format` on them is a whitespace-only
change, but they are files the Razorpay work is actively in, so reformatting
them now would mostly create conflicts. Worth doing once that work lands.

---

## 3. `origin.py` only allows a fixed list of localhost ports

**Status:** behaviour left as the contributor wrote it. Raised 2026-10-24.

The local-development origin allowance went from "any `http://localhost:` port"
to an explicit list (`:5173`, and bare `localhost`/`127.0.0.1`). A dev server on
a fallback port — Vite picks 5174 when 5173 is taken — is refused with
`origin_not_allowed`. Either add the port to `CORS_ALLOWED_ORIGINS` or widen the
check again.

**Observed 2026-10-29.** Serving the production build on `:4173` behind a proxy
(the same shape as the nginx container) produced two `403 Forbidden` responses
during sign-in, for exactly this reason. So it is not only a dev-server
annoyance: any origin not in that list is refused, which includes a container
whose public origin hasn't been added to `CORS_ALLOWED_ORIGINS`.

---

## 4. Docker Desktop does not stay running on this machine

**Status:** environment, not code. Raised 2026-10-29.

Docker Desktop has stopped on its own several times mid-session, which takes
PostgreSQL, Valkey, Mailpit and the object store with it — so the API starts
failing with `connection refused` and `git`-unrelated test runs die partway.
Set Docker Desktop to start at login and stay running, otherwise every session
begins by restarting it.

---

## 5. The realtime test suite is flaky (2–3 of 32 per run)

**Status:** pre-existing, cause not fully found. Investigated 2026-10-29.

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

**Do not** paper over this with retries or longer timeouts until the cause is
known: a lost event in a test is the same bug as a lost message on a phone.
