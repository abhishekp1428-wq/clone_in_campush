# Production readiness matrix

As at 2026-10-17, after the verification pass recorded in
[PHASE_16_20_VERIFICATION.md](PHASE_16_20_VERIFICATION.md).

Legend: **✓** done · **◐** done with a stated limitation · **✗** not done ·
**—** not applicable · **MW** needs manual setup (see
[MANUAL_WORK_FINAL.md](MANUAL_WORK_FINAL.md) and
[../phase-1-10/PHASE_1_10_MANUAL_WORK_FINAL.md](../phase-1-10/PHASE_1_10_MANUAL_WORK_FINAL.md))

| Domain | Frontend | Backend | Database | API | Realtime | Security | Tests | Mocks removed | Manual setup | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| Foundation (1–3) | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ 84 | ✓ | MW-001…009 | **COMPLETE** |
| Authentication (4) | ✓ | ✓ | ✓ | ✓ | — | ✓ fixed | ✓ | ✓ fixed | MW-010, 012, 013 | **COMPLETE** |
| College verification (5) | ✓ | ✓ | ✓ | ✓ | — | ✓ fixed | ✓ | ✓ fixed | — | **COMPLETE** |
| Liveness (6) | ✓ | ✓ | ✓ | ✓ | — | ✓ fixed | ✓ | ✓ fixed | MW-018…020 | **COMPLETE** |
| Profile & onboarding (7) | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ 113 | ✓ | — | **COMPLETE** |
| Media / photos (8) | ✓ | ✓ | ✓ | ✓ | — | ✓ | ◐ | ✓ | MW-022…026 | **COMPLETE** |
| Discover (9) | ✓ | ✓ | ✓ | ✓ | — | ✓ fixed | ✓ | ✓ fixed | MW-029, 033 | **COMPLETE** |
| Likes & quota (10) | ✓ | ✓ | ✓ | ✓ | — | ✓ fixed | ✓ | ✓ fixed | — | **COMPLETE** |
| Matching (11) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | MW-035…037 | **COMPLETE** |
| Matches (12) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ fixed | ✓ | ✓ fixed | MW-038…040 | **COMPLETE** |
| Duo & realtime (13) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ fixed | ✓ | ✓ fixed | MW-038, 039 | **COMPLETE** |
| Chat (14) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | **COMPLETE** |
| Activities & rooms (15) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | **COMPLETE** |
| **Shared moments (16)** | ✓ new | ✓ new | ✓ | ✓ new | ◐ | ✓ | ✓ 12 | ✓ | none | **COMPLETE** |
| **Confessions (17)** | ✓ new | ✓ | ✓ fixed | ✓ | — | ✓ | ◐ | ✓ | none | **COMPLETE** |
| **Notifications (18)** | ✓ new | ✓ | ✓ fixed | ✓ | — | ✓ fixed | ◐ | — | none | **COMPLETE** |
| **Payments (19)** | ✓ new | ✓ fixed | ✓ fixed | ✓ | — | ✓ fixed | ✓ 15 | ✓ fixed | **MW-041…045** | **◐ weekly only** |
| Safety & moderation (19 brief) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ fixed | ✓ | ✓ | MW-035 | **COMPLETE** |
| **Admin & operations (20)** | ✓ new | ✓ fixed | ✓ fixed | ✓ | — | ✓ fixed | ✓ 21 | ✓ fixed | **MW-046, 047** | **COMPLETE** |

"fixed" marks a column this verification pass had to correct, not one that was
already right.

## The limitations behind each ◐

| Domain | Limitation |
|---|---|
| Media (8), tests | The presigned-upload expiry check cannot run against RustFS, the local S3 stand-in, which does not enforce policy expiry. The test now skips with that reason rather than reporting a pass the local store never performed. Verify on Amazon S3. |
| Shared moments (16), realtime | The wall loads on open and after a reconnect, not over the socket. The finished activity itself is live; only the wall's own list is not, and no UI promises otherwise. |
| Confessions (17), tests | The rules helpers are tested; the **endpoints are not**. College scoping, the author-only delete and the 3-report auto-hide have no API test. Listed explicitly in [../phase-17/TESTING.md](../phase-17/TESTING.md). |
| Notifications (18), tests | Model unit tests only; **no API tests**. The ownership boundary in particular is enforced by code review, not by a test. Listed in [../phase-18/TESTING.md](../phase-18/TESTING.md). |
| Payments (19) | The ₹99/month plan needs a Razorpay subscription created against a dashboard plan (MW-044). Until then checkout **refuses** it (`422 plan_not_purchasable`) rather than charge for a subscription nobody can bill or cancel. The weekly plan is complete. |

## Launch blockers, shortest path

1. **MW-041** — Razorpay KYC and live keys. Takes working days; start first.
   Nothing can be charged without it, and startup refuses the placeholders.
2. **MW-046** — create operator accounts and enrol their authenticators.
   Without it nobody can work the report queue.
3. **MW-043** — the payment webhook, or students who close the tab mid-payment
   pay and get nothing.
4. **MW-048** — branch protection on the restored CI workflow, so this class of
   regression cannot reach `main` again.
5. **MW-047** — restrict `/admin` and rate-limit its sign-in.
6. **MW-045** — the CSP entries for Checkout, before the CSP is enforced.

Everything in group A of the Phase 1–10 register (the AWS estate) remains a
prerequisite for all of the above.

## What is honestly not built

| Thing | Status |
|---|---|
| Email notifications (beyond sign-in codes) | Not built. Phase 21+. |
| Web or native push | Not built; no VAPID keys, no service worker, no UI offering it. Phase 21+. |
| Business metrics (MRR, campus penetration, funnels) | Not built, and the fabricated dashboards that claimed them are deleted. Would need an analytics pipeline no phase specified. |
| Monthly subscription billing | Refused at the API until MW-044. |
| Moments pushed over the socket | Not built; see above. |
