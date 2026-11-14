# Reviewer access for Razorpay

Razorpay asks for an account it can sign in with before it enables live
payments. Campus Crush has no passwords: signing in means a six-digit code
emailed to a verified college address, and a reviewer has neither a college
address nor any way to read mail sent to one.

So one named account is given a code that is **handed over instead of emailed**.
Nothing else about signing in changes, and nothing exists until an operator
creates it.

---

## The form in the Razorpay dashboard

*Submit details for verification* asks where payments are accepted, then for one
set of credentials. There is no field for an explanation, so everything the
reviewer needs has to be in those two boxes and in the app itself.

| Field | What to put |
|---|---|
| Where do you want to accept payments? | **App** |
| Add your app link | `https://campuscrush.cc/downloads/campus-crush.apk` |
| Does your app require users to login…? | **Yes** |
| Add test account username/email | the address you granted |
| Add test account password | the six-digit code the grant printed |

The code goes in the password box. It is not a password — the app has none —
but it is what signs that account in, and the app's own screen tells the
reviewer so: for a granted address it reads **"Enter your code"**, says *"No
email is sent for this account"*, and offers no Resend button. Without that,
they would wait for mail they cannot receive and mark the app as broken.

**Grant the access before submitting this form.** Submitted first, the reviewer
tries credentials that do not exist yet, and the first thing they see is a
failure.

---

## What to send Razorpay

If you also get a chance to write to them (a support thread or a reply), send
this:

```
App:    https://campuscrush.cc/downloads/campus-crush.apk
        (or open https://campuscrush.cc on an Android phone and install it)

Email:  <the address you granted>
Code:   <the six digits the command printed>

How to sign in
  1. Open Campus Crush.
  2. Tap "Log in" and enter the email address above.
  3. The app asks for a six-digit code and will say "Enter your code" for this
     account. Type the code above. No email is sent: this account's code is
     supplied directly, because it is not a student's mailbox.
  4. You are signed in. Tap Profile, then Campus Crush+ (or Plan), to see the
     plans and open Razorpay Checkout.

The code is single use per attempt, like any other sign-in code here: if the
screen times out, go back, enter the address again and type the same code.
```

Add a line telling them the access ends on the date the command printed, and
that you will extend it on request.

**Buying a plan is not required**, and you should say so: a plan activates only
after this server has verified the payment signature and seen a captured
payment. Opening Checkout proves the integration without money moving.

---

## Granting it

On the server, in `/opt/campus-crush/deploy`:

```bash
docker compose -f docker-compose.prod.yml exec api \
  python -m app.cli reviewer grant \
  --email reviewer@razorpay.com \
  --college <your college slug> \
  --operator "<your name or email>" \
  --days 14 \
  --note "Razorpay activation review"
```

`colleges list` prints the slugs. The command prints the code **once**: it is
stored only as an HMAC, so if you lose it, grant again (which replaces the old
code) rather than trying to recover it.

Check or end it at any time:

```bash
… python -m app.cli reviewer list
… python -m app.cli reviewer revoke --email reviewer@razorpay.com
```

**Revoke it as soon as the review is done.** Revoking takes effect immediately,
including against a code already on the reviewer's screen.

---

## What the account can and cannot do

It is an ordinary student account with nothing added.

| | |
|---|---|
| Sign in with the given code | yes, and only at the one address the grant names |
| Reach plans and open Razorpay Checkout | yes |
| Admin console, moderation, operator tools | **no** — it is not an admin account |
| See other students | only what any student sees; it holds no special read access |
| Grant itself a plan | no; a plan needs a verified, captured payment |

The profile is provisioned complete, labelled *Payments Reviewer*, with no
photographs and a bio that says it is a review account and not a student. That
is deliberate: sign-up here requires a live face check, which a reviewer cannot
and should not pass.

---

## Why this is not a back door

* **Nothing exists by default.** With no `reviewer_access` row, every address on
  the system behaves exactly as it did before. There is no setting, no
  environment variable and no build flag that turns a bypass on.
* **One address, one code.** The code is accepted only for the address its row
  names. It is bound to that row by the HMAC, so a code from one grant cannot be
  replayed against another.
* **Never stored in the clear.** `HMAC-SHA256(AUTH_SECRET, "reviewer", row id,
  code)`. The plain code exists only in the terminal output at the moment it is
  created; it is not in the database, the logs, the API, the frontend bundle or
  the APK.
* **It expires.** At most 30 days, 14 by default, chosen when granted.
* **It can be ended instantly**, even mid-sign-in.
* **It is not softer than a student's code.** The same single-use challenge, the
  same expiry, the same cap on wrong guesses, and the same rate limits per
  address and per network.
* **It locks after 20 wrong guesses, for its whole life.** This matters more
  than it sounds. A student's code is safe partly because it dies in ten
  minutes; a reviewer's stands still for a fortnight, and the ordinary limits
  would still allow roughly 34,000 tries at a six-digit number over that time —
  about a 3% chance for someone who knows the address. Counting wrong guesses
  against the grant itself cuts that to 20 tries, or 0.002%, and the grant then
  ends until an operator issues a new one.
* **It refuses to take over a real account.** Granting to an address that has
  already finished signing up is rejected, because a grant rewrites college
  membership, marks the account as having passed the live human check, and
  hands a standing code to someone outside the company. A typo in `--email`
  stops at the command line instead of quietly giving away a student's account.
* **Everything is recorded.** `reviewer.granted`, `reviewer.revoked`, and each
  sign-in as `auth.signed_in` with `method: reviewer_code` and the operator who
  granted it.

What it costs: anyone who learns both the address and the code can sign in as
that one account until it expires or is revoked. That is the same exposure as
any shared demo login, which is why it is time-boxed, logged, and powerless.

---

## If Razorpay insists on a password

There isn't one, and inventing one would mean adding passwords to a product
that deliberately has none. Tell them:

> The app uses passwordless email OTP sign-in, so there is no password to
> share. We have provisioned a dedicated reviewer account whose one-time code
> is supplied directly instead of being emailed. The email address and code are
> above, and they work exactly like a normal sign-in.

---

## For the record: what changed in the code

* `reviewer_access` table and `otp_challenges.reviewer_access_id`
  (migration `f2b7c41d9ae6`).
* `app/modules/auth/reviewer.py` — grant, revoke, list, and the lookup used at
  sign-in. All reviewer logic lives here.
* `app/modules/auth/otp.py` — two branches: a granted address takes its code
  from the grant and sends no email, and a challenge marked as a reviewer's is
  verified against that code and skips the college lookup (the account already
  has its membership). Everything else in the file is untouched.
* `app/cli.py` — the `reviewer` command group.
* `tests/auth/test_reviewer_access.py` — 15 tests, most of them about what this
  must *not* allow: another address, a revoked grant, an expired grant,
  unlimited guesses, taking over a student's account, or any operator power.

* `app/modules/payments/service.py` — one condition: a live reviewer grant
  passes the test-key checkout gate. On a deployed server's test keys only
  `PAYMENT_TESTERS` may pay, and a reviewer told "payments open soon" would
  report the integration as broken. The grant is already deliberate, named and
  time-boxed, so it stands in for that list rather than widening it — and
  revoking the grant closes this too. On live keys the gate is open to everyone
  and none of it applies.
