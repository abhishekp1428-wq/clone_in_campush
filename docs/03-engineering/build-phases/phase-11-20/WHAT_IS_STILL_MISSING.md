# What is still missing

The brief asks for this explicitly: at the end, do not pretend the product is
complete. As at 2026-10-17, here is everything that is not done, classified.

## BLOCKED on manual setup (code is ready, waiting on an account or console)

| Thing | Blocked by | Consequence today |
|---|---|---|
| Any real payment | **MW-041** Razorpay KYC + live keys | Checkout works end to end in local; staging and production **refuse to start** on the test-mode placeholders, by design |
| Payments surviving a closed tab | **MW-043** webhook + secret | The browser's verify call is the only path; a student who closes the tab mid-payment pays and is not credited |
| The operator console being usable | **MW-046** create accounts, enrol authenticators | The console is correct and tested, but nobody has a credential, so the report queue cannot be worked |
| Liveness, email, photos, the whole deploy | Phase 1–10 register, group A | Local and CI use docker-compose stand-ins |

## PROVIDER DEPENDENCY (needs a one-time check against the real service)

| Thing | Why it cannot be automated here |
|---|---|
| Razorpay order payload and signature round-trip (**MW-042**) | The tests substitute the gateway. What they cannot prove is that Razorpay accepts our order body and that the signature Checkout returns matches the one we compute. Must be done once against test mode, including a tampered response and a duplicate webhook |
| Presigned-upload expiry | RustFS, the local S3 stand-in, does not enforce presigned POST policy expiry; Amazon S3 does. The test now **skips with that reason** against the local store rather than reporting a pass the local store never performed |
| One vendor's QR scanner | Interoperability is **covered**: `tests/admin/test_totp.py` matches all six RFC 6238 SHA-1 vectors, so any conforming authenticator produces codes the server accepts. What is left is one app's scanner reading our QR code, which MW-046 confirms at first enrolment |

## NOT IMPLEMENTED (and not claimed anywhere)

| Thing | Note |
|---|---|
| **Monthly subscription billing** | A recurring plan needs a Razorpay subscription created against a dashboard plan. Not written. `create_checkout` **refuses** `crush_plus_monthly` with `422 plan_not_purchasable`, and the Plan screen says monthly billing is not open yet. Charging for a locally invented subscription id would leave a subscription nobody can bill or cancel. **MW-044** |
| Email notifications | Only sign-in codes are emailed. No notification email of any kind |
| Web or native push | No VAPID keys, no service worker, nothing in the UI offering it |
| Shared moments pushed over the socket | The wall loads when the Duo opens and after a reconnect. The finished activity itself **is** live; only the wall's own list is not, and no screen promises otherwise |
| Business metrics | Nothing in the system measures MRR, campus penetration or funnel conversion. The dashboards that displayed them were deleted because every figure was invented |
| Multi-college rollout | The schema and configuration support it; only MITS Gwalior is seeded |

## TEST COVERAGE GAPS (stated rather than papered over)

These are real gaps in phases whose code is complete. They are written up in
each phase's own TESTING.md.

| Domain | Missing |
|---|---|
| Confessions (17) | **No API-level tests.** College scoping, the author-only delete, love idempotency, the 3-report auto-hide, and the guarantee that no response carries `author_id` — all enforced by code review rather than by a test |
| Notifications (18) | **No API-level tests.** Most importantly, that one student cannot mark another's notification read |
| Admin console screens | No component tests. The panels are thin and the authority they rely on is tested server-side |

Added in this pass where the risk was highest: payments (15), admin sign-in and
authorization (13), shared moments (9 + 4), the demo-login gate (4), incognito
in Discover (6), and the deployed-config refusal of test payment credentials.

## PRODUCTION RISKS

**None outstanding.** The three P0s found in this pass are fixed, with
regression tests:

| Was | Now |
|---|---|
| `/v1/auth/demo-login` minted a verified session for any address, in production | 404 in any deployed environment, before touching the database |
| `/v1/payments/verify` skipped the signature for a client-chosen `payment_id` prefix | Only `app_env == "local"` skips it; nothing in the payload influences it |
| Admin sign-in accepted any six digits | Real TOTP against the enrolled secret, with replay protection |

The one risk worth restating because it is not a code defect: **CI had been
deleted**. It is restored, and **MW-048** adds the branch protection that stops
it being removed again. Without that, nothing prevents a repeat of exactly this
situation — eight failing tests, nine unformatted files and a model/migration
mismatch sitting on `main` under documentation that said COMPLETE.

## Phase 21+ (the brief's own list, checked against reality)

| Candidate | Status |
|---|---|
| Matching, Matches, Duo, chat, rooms, moments, notifications, payments, moderation, admin | **Done** (phases 11–20) |
| Observability expansion | Partial: structured logs, request ids and the outbox alarm (MW-036) exist. No tracing, no dashboards, no SLOs |
| Production deployment | Not done; the entire AWS estate is group A of the Phase 1–10 register |
| Email and push notifications | Not started |
| Multi-college growth | Not started |
