# Security: what protects Campus Crush, and what's still open

Every protection below is in the code and, where it says so, held by an
automated test that fails if it ever stops working. Reviewed 2026-11-08.

## Payments

| Protection | How |
|---|---|
| A payment must be real | Every confirmation (in the app, the redirect back from the bank, the webhook) checks Razorpay's signature in constant time, then asks Razorpay itself that the payment is **captured**, for **this order**, for the **exact amount and currency** |
| The price can't be changed by the phone | The amount comes from the `plans` table when the order is created, never from the request |
| You can only confirm your own order | An order is looked up by its Razorpay id **and** the signed-in student |
| One payment, one plan | The app's confirmation and Razorpay's webhook race; a row lock means only one grants. A webhook delivered twice, or two copies at once, grant once (event id claimed in one statement) |
| A payment can't be reused | Confirming an order that's already paid with a different payment is refused |
| Test cards can't buy plans | On test keys, only `PAYMENT_TESTERS` can check out; everyone else sees "Payments open soon" *(fixed today)* |
| No scripted abuse | 20 checkouts and 40 confirmations per student per hour *(fixed today)* |
| A checkout can't be replayed for another plan | The same idempotency key with a different plan is refused *(fixed today)* |
| No accidental downgrade | Buying Crush while Crush+ runs is refused with the reason, instead of silently ending Crush+ *(fixed today)* |
| The webhook can't be flooded | Bodies over 64 KB are refused before anything is read or checked *(fixed today)* |
| No fake messages in the app | The redirect from Razorpay can only show plain sentences; links and phone numbers become "The payment didn't go through." *(fixed today)* |
| No card or contact details kept | Webhook records keep ids, amounts and status only |
| Wrong keys can't be deployed | A deployed server refuses to start on placeholder keys or simulated payments, and production refuses test keys |
| One confirmation email per payment | Queued in the payment's own transaction, sent after it, retried if email is down, and marked sent so a retry never sends twice *(new today)* |

Tests: `backend/tests/payments/` (53 tests).

## Accounts and sign-in

| Protection | How |
|---|---|
| Only students | Sign-up needs an email at a supported college, proven by a 6-digit code |
| Codes can't be guessed | Codes are stored hashed, expire in 10 minutes, allow a few wrong tries each, and requests are rate limited per address and per network |
| A real person, once | A live selfie check (AWS Rekognition) before any profile, Discover or like |
| Which student | A college ID or library card checked by an operator; the photo is deleted the moment it's decided |
| Sessions | An httpOnly, Secure, SameSite=Lax cookie that lasts at most 30 days; logging out, a suspension or a ban ends sessions at once |
| Cross-site requests | Every change (POST, PUT, PATCH, DELETE) must come from the app's own origin; so must the live connection (WebSocket) |

## The admin console

| Protection | How |
|---|---|
| Strangers never reach it | A password prompt (Caddy) in front of `/admin` and its API; shut until `admin-gate.sh` sets the password |
| Two factors behind that | Operator email + a 6-digit authenticator code; a used code can't be reused |
| Guessing stops | 5 wrong codes lock an address for 15 minutes, 20 lock a network for an hour; an unknown address answers the same as a wrong code |
| Least privilege | Support, moderator and admin roles; every action is in the audit trail |
| Recovery | Every operator task also works from the server's command line |

## Privacy

| Protection | How |
|---|---|
| Photos give nothing away | Re-encoded with all metadata removed (no GPS location, camera serial or time); the original upload is deleted; uploads are signed for an exact type and size |
| Branch and year | Help order Discover but never leave the server |
| Who likes you | On Free the server sends the newest liker only; the rest are a count, not hidden data the app could reveal |
| Notifications | Never name who liked you or who joined |
| Confessions | Anonymous |
| Logs | No emails, message text, answers, sign-in codes, card details or secrets, and no exception messages on a server: see "Logging and error reporting" below |
| Honest wording | The privacy notice no longer says only two people can read a Duo: it states plainly that Campus Crush holds the keys, that a moderator can open a reported message, and that every such look is logged *(corrected 13 Nov 2026)* |
| Deleting an account | Settings → Delete account (type DELETE). Photos leave storage first (if that fails, nothing is deleted); then the account and everything in it, and every session on every device. Payment records stay without the person (accounting law). The email can't re-join for 30 days (only a keyed one-way scramble is kept), so delete-and-rejoin can't farm Free swaps or invite bonuses *(new today)* |
| Legal pages | Privacy, Terms of use, Cancellation and refunds, Contact (with the Grievance Officer), public on the website and in the app *(new today)* |

## The server

| Protection | How |
|---|---|
| Only the web is open | The firewall admits SSH, HTTP and HTTPS only; the database and cache aren't reachable from outside |
| SSH | Key only; passwords switched off |
| HTTPS | Automatic Let's Encrypt certificates, HSTS on every page |
| Browser hardening | `Permissions-Policy` (camera only, in our own page; no microphone or location), `Cross-Origin-Opener-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and no `Server` header naming the software *(added 13 Nov 2026)* |
| Content Security Policy | Sent as **Report-Only** until a real sign-up and a real payment prove it: the page carries no inline script (the browser check is its own file), so the enforcing version needs no `unsafe-inline` for script. Turning it on is one renamed header: DEPLOY_ORACLE.md, "Turning the content security policy on" |
| A missing file is a 404 | `/.env`, `/.git/config` and the like answered 200 with the app's own page, which every scanner reports and search engines index. Anything with a file extension, or under a dotted folder, is now served or refused as a file *(fixed 13 Nov 2026)* |
| Stale pages after a deploy | HTML is `no-cache`, so a browser never reuses a page that asks for asset names a deploy has removed. Hashed assets stay immutable; fonts and icons are cached a day *(fixed 13 Nov 2026)* |
| Secrets | Only in `deploy/.env` (mode 600) on the server, never in git |
| Updates | Ubuntu installs security updates automatically |
| Dependencies | 0 known vulnerabilities in the app's packages; the server's were patched today (Pillow, pyasn1, certifi, dnspython) |
| Backups | Every night at 08:45 India time, checked for completeness |

## Logging and error reporting

One policy covers every log line, enforced in `backend/app/core/logging.py` rather than at each call. Every line passes through that processor chain: the API's, the worker's, the CLI's, Uvicorn's and every library's. *(Added 24 Nov 2026.)*

**Never logged, in any environment:** credentials and secrets. A key becomes `[REDACTED]`, at any depth, when it contains one of these (ignoring case, spaces, `_`, `-` and `.`, so `sessionToken` and `X-Auth-Token` count): <!-- policy:SECRET_KEY_PARTS --> `password`, `passwd`, `passphrase`, `passcode`, `secret`, `token`, `authorization`, `authorisation`, `cookie`, `otp`, `codehash`, `apikey`, `accesskey`, `privatekey`, `signature`, `credential`, `csrf`, `redflag`, `birth`, `dob`, `sessionid`. A part under four letters (`otp`, `dob`) counts only as a whole word of the key, so `user_otp` is masked and `not_paid` is not. So does a key that is exactly one of: <!-- policy:SECRET_KEYS --> `auth_code`, `code`, `login_code`, `pin`, `sign_in_code`, `signin_code`, `verification_code`. Bearer and Basic tokens, AWS signature and credential parameters, and AWS key ids are also masked inside free text.

**Never logged outside `APP_ENV=local`:** personal data and content. A key is masked when its last word is one of: <!-- policy:PERSONAL_WORDS --> `address`, `answer`, `answers`, `bio`, `body`, `caption`, `card`, `choice`, `choices`, `comment`, `comments`, `content`, `data`, `email`, `emails`, `guess`, `guesses`, `headers`, `html`, `key`, `keys`, `link`, `location`, `message`, `messages`, `mobile`, `note`, `notes`, `payload`, `phone`, `prompt`, `prompts`, `query`, `reply`, `subject`, `text`, `upi`, `uri`, `url`, `urls`, `vpa`. So is a key that is exactly one of: <!-- policy:PERSONAL_KEYS --> `bcc`, `cc`, `client`, `client_addr`, `client_ip`, `display_name`, `first_name`, `forwarded_for`, `full_name`, `gender`, `handle`, `instagram`, `ip`, `last_name`, `lat`, `latitude`, `legal_name`, `lng`, `longitude`, `mobile_number`, `name`, `nickname`, `phone_number`, `pronouns`, `query_string`, `recipient`, `recipients`, `remote_addr`, `remote_ip`, `sender`, `to`, `user_agent`, `user_name`, `username`, `x_forwarded_for`. Email addresses are also masked inside free text. Locally this is the developer's own test data, and the outbox's `email_written` line shows the sign-in code on purpose.

These lists are the code's own (`SECRET_KEY_PARTS`, `SECRET_KEYS`, `PERSONAL_WORDS`, `PERSONAL_KEYS` in `core/logging.py`); `tests/security/test_policy_docs.py` fails if this page and the code ever differ.

**Exceptions** are logged as `error_type` plus an `exception` traceback. The traceback names each frame (`app/modules/x.py:120 in send`) and each exception type in the chain. It never includes the message, the source line or local variables, because a message can quote anything, from a chat message to PostgreSQL's `Key (email)=(…)`. Only `APP_ENV=local` sees the standard traceback with messages, and even there no locals are shown. Every other environment gets the strict form, including `test`, `development` and a misspelt name.

**Also enforced:**
- Strings are cut at 1,000 characters.
- An object the policy doesn't know is logged as `<TypeName>`, never by its `repr`.
- Access lines record the route (`/v1/duos/{duo_id}`), with no ids and no query string. A path no route matched is logged as `<unmatched>`.
- Uvicorn's WebSocket lines lose the client address and the query string.
- These libraries never log below INFO, whatever `LOG_LEVEL` says: <!-- policy:CHATTY_LIBRARIES --> `asyncio`, `boto3`, `botocore`, `google.auth`, `httpcore`, `httpx`, `requests`, `s3transfer`, `urllib3`, `websockets`, `PIL`, `multipart`, `python_multipart`. They write bodies, URLs, frames or a photo's EXIF (GPS included) at DEBUG. `httpx` never logs below WARNING, because it writes every URL at INFO.
- Python warnings are logged as their place and category only; a crash that escapes `main` (API, worker, CLI, a migration) is logged through the policy instead of Python's default traceback.
- Migrations run under the same policy outside local and test, with SQL parameters hidden.
- On a server, Uvicorn's own DEBUG and TRACE output (WebSocket frames, request headers) is off.
- Caddy's access log, and its own log (a 502's error line carries the request), drop the query string from the URL, the Referer and a redirect's `Location` (a payment's outcome), cut the client's address to its network (IPv4 /24, IPv6 /64), and drop the `X-Forwarded-For` the client sent. Caddy already masks `Cookie` and `Authorization`.

**Error responses:** a 500 is always `{type, title, status, code: "internal_error", requestId}`, and the same `requestId` is on the log line. A 422 keeps its `validation_failed` shape and its `fields`. A field's message is pydantic's own only when it is built from the schema (a length, a pattern, the allowed values), or is a validator's sentence that repeats no run of six or more characters of what was sent (compared case-insensitively, whitespace collapsed, every list item and nested value included). Anything else becomes `Invalid value.`.

**Only `APP_ENV=local` and `APP_ENV=test` may use** `LOG_LEVEL=DEBUG`, `EMAIL_TRANSPORT=outbox` or `DATABASE_ECHO=true`; `test` is the automated suite, never a shared server. Every other environment refuses to start with any of them, `development` included. SQL parameters are hidden from errors everywhere else too. A refused setting is reported by its name, never its value.

**Logging safely in new code:**

```python
log = get_logger(__name__)

log.info("message_sent", duo_id=str(duo.id), message_id=str(message.id))  # ids, counts, states
log.warning("storage_failed", operation="put", error=exc)  # pass the exception: its type is logged
try:
    ...
except Exception:
    log.exception("job_failed", job=job.name)  # type and frames, never the message
```

Log ids, counts, states and stable error codes. Never log what a student wrote, read or chose. Pass `error=exc` instead of `str(exc)`, and never put data into the event name with an f-string.

**Tests:** `backend/tests/security/` covers:
- the redaction processor;
- exception rendering in each environment;
- library and Uvicorn lines;
- 500 and 422 bodies;
- the access-line route;
- each background loop's failures: housekeeping, the outbox, the media worker and a single media job, realtime delivery and the realtime listener;
- the config refusals;
- one end-to-end test that signs in with a code, sends a chat message and seals an answer at DEBUG, then searches the whole log for each of them.

Older guards: `tests/foundation/test_logging.py` and `tests/activities/test_sealed.py`.

## Still open: decisions and manual steps

1. **Backups are on the server's own disk only.** If that disk fails, they go with it. Set `BACKUP_BUCKET` (an S3 bucket) or an Oracle boot-volume backup policy.
2. **Live payments.** Until Razorpay KYC and live keys, only `PAYMENT_TESTERS` can buy. Then set the live keys, `APP_ENV=production`, and the Live-mode webhook.
3. **Legal pages: details from your team.** The pages are live with what we have (`frontend/src/config/legal.ts` holds the facts in one place). Still to add: the Grievance Officer's **name** (the IT Rules require it), the business's **registered address** (Razorpay's live activation checks the Contact page for it), the legal form of SixSevnSocials, and the city whose courts handle disputes.
4. ~~**SES production access**~~ — granted 13 Nov 2026 (AWS case 179395882900491). Sign-in codes and receipts now reach any address. Watch the SES **Reputation metrics** page: AWS pauses an account whose bounce rate passes 5% or complaints pass 0.1%, and account-level suppression is on to keep bounces from repeating.
5. **Phone push notifications** need a Firebase project and a new APK; notifications are in-app until then.
6. **AWS root account:** keep MFA on, and use it only for account settings.
