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
| Logs | No emails, message text, card details or secrets |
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

## Still open: decisions and manual steps

1. **Backups are on the server's own disk only.** If that disk fails, they go with it. Set `BACKUP_BUCKET` (an S3 bucket) or an Oracle boot-volume backup policy.
2. **Live payments.** Until Razorpay KYC and live keys, only `PAYMENT_TESTERS` can buy. Then set the live keys, `APP_ENV=production`, and the Live-mode webhook.
3. **Legal pages: details from your team.** The pages are live with what we have (`frontend/src/config/legal.ts` holds the facts in one place). Still to add: the Grievance Officer's **name** (the IT Rules require it), the business's **registered address** (Razorpay's live activation checks the Contact page for it), the legal form of SixSevnSocials, and the city whose courts handle disputes.
4. ~~**SES production access**~~ — granted 13 Nov 2026 (AWS case 179395882900491). Sign-in codes and receipts now reach any address. Watch the SES **Reputation metrics** page: AWS pauses an account whose bounce rate passes 5% or complaints pass 0.1%, and account-level suppression is on to keep bounces from repeating.
5. **Phone push notifications** need a Firebase project and a new APK; notifications are in-app until then.
6. **AWS root account:** keep MFA on, and use it only for account settings.
