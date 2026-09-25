# Phase 10 manual setup

Nothing new is needed to run locally, in CI, or to deploy. Plans are reference data from the initial migration, and grants need no configuration. The rows below are also in [MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md).

| ID | What | Blocks |
|---|---|---|
| **MW-030** | **Payments (Razorpay).** Paid plans can't be bought yet: the app says "payments open soon". Selling Crush+ needs a Razorpay account (KYC, settlement account), weekly and monthly subscription plans matching the `plans` table, the key id, key secret and webhook secret in Secrets Manager, pricing and refund terms from Legal, and the payments phase (roadmap Phase 20): checkout, server-side verification and signed webhooks writing `entitlements`. The app's success callback must never grant a plan. | Selling paid plans. A Free-only launch is not blocked. |
| **MW-031** | **Operations: who may grant plans.** Until payments exist, `python -m app.cli plans grant --email … --plan … --days … --note …` is the only way onto Crush+ (testers, support gestures). Decide who may run it (a one-off ECS task with the production database secret), what a note must say, and review the `plan.granted` / `plan.revoked` audit records monthly. | Nothing technical. It's an operational control. |
| **MW-032** | **The Duo is still a local preview.** Matches are real, but the Duo a match opens (conversation, activities, rooms) runs on the device with a simulated partner. Since this phase that partner is a **real student**: the preview writes replies, answers and presence under their name, which they never wrote. The only disclosure is in the Duo's settings ("In this preview, {name}'s replies, answers and presence are simulated."). Real Duos are roadmap Phases 13–17 (realtime, chat, activities, rooms, lifecycle), built on the server's `matchId`. Until then the Duo must not reach real users: staging only, with testers told. | **Public launch.** Two real students can match, but can't reach each other through the Duo, and the preview speaks for them. |

## Verifying a grant in staging

1. `python -m app.cli plans grant --email <tester> --plan crush_plus_weekly --days 7 --note "staging check"`
2. Sign in as the tester. The Discover header and Profile → Likes & plan show "25 likes left".
3. `python -m app.cli plans revoke --email <tester>`. The next like starts a Free period (7).
4. `SELECT action, created_at FROM audit_logs WHERE action LIKE 'plan.%' ORDER BY created_at DESC LIMIT 2;` shows both actions.
