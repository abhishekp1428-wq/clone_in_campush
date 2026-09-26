# Phase 1–10: final production code audit

A full pass over both apps after Phase 10 (2026-09-25). It covered:

- the brief's mock search, classified in [PHASE_1_10_MOCK_ELIMINATION_REPORT.md](PHASE_1_10_MOCK_ELIMINATION_REPORT.md);
- the brief's security questions, across every phase;
- response DTOs, logging, configuration, secrets and dependencies;
- every user-facing page that makes claims about the data.

Everything found was either fixed in this pass or is tracked with an owner and
a blocker in [MANUAL_WORK_REQUIRED.md](MANUAL_WORK_REQUIRED.md).

## Findings

| # | Area | Finding | Severity | Resolution |
|---|---|---|---|---|
| A-01 | Likes (Phase 10) | Two students liking each other at the same moment deadlocked in PostgreSQL, or, without the deadlock, made no match | High | **Fixed**: `FOR NO KEY UPDATE` plus a pair advisory lock; reproduced by a test before the fix |
| A-02 | Matches (Phase 10) | The list stopped at 100 and the app ended local Duos missing from it | Medium | **Fixed**: keyset pages with an owner-bound encrypted cursor; the app reads every page |
| A-03 | Matches (Phase 10) | A refresh in flight could end a Duo just made by a like-back | Medium | **Fixed**: Duos created after the request are left alone |
| A-04 | Likes (Phase 10) | No request limit on likes; expired idempotency keys piled up | Low | **Fixed**: 120 a minute per student; a student's expired keys are deleted by their next like |
| A-05 | Likes (Phase 10) | A failed quota fetch never retried | Low | **Fixed**: retried every 15 s |
| A-06 | Privacy page | Said likes, passes and matches were stored only in the browser, and called the app a prototype | High (a privacy statement that was false) | **Fixed**: states exactly what the server keeps, and what the device still keeps (Duo contents, confessions) |
| A-07 | Help page | Said a like is invisible to its recipient (they see it in "Likes you"), that plans can be switched, and that matches return only on the same device | Medium | **Fixed** |
| A-08 | Settings | "Developer: … erase all demo data" and "A design prototype" shown to every student | Low | **Fixed**: "This device: clear Duos on this device / log out and clear this device"; renamed `clearThisDevice` and `clearDeviceDuos` |
| A-09 | Seed policy | Phase 2 promised `python -m app.cli seed dev`; it didn't exist | Medium (a promised control) | **Fixed**: `app/dev_seed.py`, refused outside local and development, marked `dev-seed-*`, removable, with tests |
| A-10 | Developer docs | The frontend README, AGENTS.md and ARCHITECTURE.md still described a frontend-only prototype (code 123456, local accounts, `photoStore`), steering future work wrong | Medium | **Fixed**: rewritten for the real stack |
| A-11 | Docs | The manual-work register's table was split after MW-005; two other tables broke on a `\|` inside code | Low | **Fixed**, and every table in `docs/production` was checked by script |
| A-12 | Duo | Since matches are real, the simulated Duo partner writes replies and answers under a real student's name. It's disclosed only in Duo settings | **High (launch)** | **Tracked: MW-032, blocks public launch** |
| A-13 | Confessions | The wall shows bundled posts as if students wrote them, and reports stay in the browser | **High (launch)** | **Tracked: MW-034, blocks public launch** |
| A-14 | Discover | "Intent is a signal, not a filter", but an opt-in "What they're looking for" filter exists; Phase 9's README said otherwise | Medium (product rule) | Phase 9 README corrected. **Tracked: MW-033 (product decision before production)** |
| A-15 | Dependencies | `react-router` 6: two moderate advisories (open redirect via a backslash path in `<Link>`/`navigate`; SSR deserialisation). The app never navigates to a user-supplied path and has no SSR, so neither is reachable today | Low | **Open**: upgrade to React Router 7 before production (a breaking upgrade; not done in this pass) |
| A-16 | Stale code | `lib/intent.ts` (old intent labels) and `pages/Splash.tsx` (never renders) | Info | Accepted; documented in ARCHITECTURE.md; delete after launch |
| A-17 | Stale comments | "(simulated) Google sign-in", "Developer reset" | Info | **Fixed** |

## The brief's security questions

| Question | Answer, with the evidence |
|---|---|
| Can another user access this user's resource? | No. Own resources are found through the session (`/v1/me/*`, `/v1/profile/me`), never an id from the client. Other students are addressed by a random public id and only through Discover's visibility rules. Media, matches and liveness sessions of another student are `404`. Tests: `test_another_students_media_does_not_exist_for_you`, `test_another_students_session_cant_be_used`, `test_unmatching_ends_it_for_both` (an outsider gets 404) |
| Can the client modify a server-owned value? | No. Request DTOs are `extra="forbid"`. Membership, verification, completeness, photo status, the plan, the quota and matches are computed on the server, and no endpoint accepts them. Tests: `test_a_forged_client_result_changes_nothing`, the likes E2E (a direct API like at zero is refused) |
| Can a request be replayed? | Sign-in codes are single-use, and a liveness decision is final and replays identically. A like replayed with its key returns the first answer and spends nothing; reused with another body, the key is refused |
| Can a request be duplicated? | Unique constraints make duplicates impossible: one like per pair, one match per ordered pair, one membership, one profile per user, one pass per pair. Completing an upload twice queues one job. Ten simultaneous likes with one left spend one |
| Can rate limits be bypassed? | Limits live in Redis, keyed by hashed identifiers: codes per email and per IP, verification per IP, live checks per student, uploads per student per day, reports, likes per student. The per-IP limits depend on the proxy trust setting (MW-014) |
| Can an unauthenticated user access it? | Only health, readiness and the public client configuration are open. Every other route needs a session (`test_protected_endpoints_require_a_session`) and a trusted Origin for writes (`test_requests_without_an_origin_are_refused`) |
| Can a blocked user bypass the block? | No. Blocks apply both ways in the feed, the profile view, likes received, liking (`visible_account`), the matches list (`visible_rows`), and end any match. Tests in `tests/discovery/test_decisions.py` and `test_only_people_you_can_see_can_be_liked` |
| Can private fields leak? | Public profile DTOs are allow-listed. Red flags (encrypted at rest), birth date (only age), email, identity, account ids, scores and moderation data never appear. Tests: `tests/profiles/test_access.py`, and the discovery privacy-isolation test |
| Can a user escalate privileges? | There are no roles in the API. Operator actions (colleges, plan grants, seeding) are CLI commands that need the database secret, and the seed refuses deployed environments |

## Logging and privacy

- structlog JSON in deployed environments, with a request id on every line and
  in every problem response.
- Codes and tokens never reach the logs (`test_codes_and_tokens_never_reach_the_logs`).
  The like, report and liveness paths log no answers, profile ids, videos or
  keys. Liveness keeps only the decision and confidence, never images
  (`test_create_session_keeps_no_images_and_scopes_the_browser_credentials`).
- IPs are stored and rate-limited only as keyed hashes.

## Configuration

Deployed configuration (`staging`, `production`) refuses:

- local liveness and moderation providers;
- local object-store keys and endpoints;
- non-HTTPS origins, and default or short secrets.

Loading `APP_ENV=staging` with local values fails at start-up (checked again in
this audit). The smoke boot passes against the local stack.

## Secrets

- A scan of every tracked file for AWS access keys, private keys, Razorpay,
  Stripe, Slack, GitHub and Google API keys found only
  `ASIATESTTESTTESTTEST`, a fake value in a Rekognition test.
- The only tracked env files are `backend/.env.example` and
  `frontend/.env.example`. They hold local placeholders (`change-me-local-only-…`)
  and say that deployed secrets come from Secrets Manager.
- Documentation names secrets but holds no values.

## Dependencies

| App | Tool | Result |
|---|---|---|
| Backend (129 pinned production packages from `uv.lock`) | `pip-audit` | No known vulnerabilities |
| Frontend (production dependencies) | `npm audit --omit=dev` | 2 moderate, both in `react-router` 6 (A-15) |

## What this audit did not cover

- Infrastructure that doesn't exist yet: AWS accounts, IAM policies as
  deployed, WAF, CloudFront headers. That is the manual work, groups A and B.
- A penetration test of a deployed environment. Recommended after staging
  acceptance.
- Features outside Phases 1–10 beyond classifying them: Duo, Confessions, Duo
  media, notifications, payments.
