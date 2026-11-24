# Phases 11–20: baseline and audit of the existing Matching and Matches work

> **Status: historical.** A point-in-time report from 2026-10-06, written at the start of Phases 11 to 20. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

Written 2026-10-06, when the second Phase 11–20 brief arrived. That brief
("PHASE 11 → PHASE 20 FULL PRODUCTION IMPLEMENTATION PROGRAM") numbers the
phases differently from the brief this run began with
(`docs/03-engineering/build-phases/phase-11-20/PHASE_11_20_PROMPT.txt`). This file records:

- where the repository stands;
- an independent audit of the matching and Matches work;
- how the two briefs map onto each other;
- what changes in the plan.

## 1. Repository state

- Branch `main`. Committed:
  - `c6489c2` Phase 13 (Duo chat);
  - `48687ac` Phase 12 (realtime);
  - `66f012d` Phase 11 (safety core, the Duo on the server);
  - `de0f982` Phases 1–10 final deliverables.
- Uncommitted: **Phase 14 (Duo activities)**, implemented and verified:
  - pytest 23 new activity tests, plus the sealing contract test;
  - Vitest 124;
  - Playwright 23 of 23, including the new two-browser activities spec.
  - It is committed once the full pytest regression finishes.
- Stack (unchanged since Phases 1–10):
  - backend: FastAPI on Python 3.11.9, SQLAlchemy 2 async and PostgreSQL,
    Alembic, Valkey (rate limits, presence, realtime fan-out), a transactional
    outbox, Starlette WebSockets (not Socket.IO), S3-compatible storage, SES or
    SMTP;
  - frontend: React 18 + TypeScript strict + Vite, Vitest, Playwright (Edge).
  - The pasted brief's "likely NestJS + Socket.IO" doesn't apply. The realtime
    layer is FastAPI's WebSocket with a Valkey pub/sub fan-out (Phase 12,
    `docs/03-engineering/build-phases/phase-12/EVENTS.md`).

## 2. How the two briefs line up

| Pasted brief | Built as (this run's numbering) | State |
|---|---|---|
| 11 Matching | Phase 10 (likes, quota, matches) + Phase 11 (the Duo on the server, lifecycle) | Audited below: **COMPLETE**, one defect (F-1) |
| 12 Matches | Phase 10 (`GET /v1/matches`, unmatch) + 13 (conversation summary) + 14 (activity summary) | Audited below: **PARTIALLY COMPLETE** (F-2, F-3) |
| 13 Duo foundation + realtime | Phases 11 and 12 | COMPLETE (`docs/03-engineering/build-phases/phase-11`, `phase-12`) |
| 14 Duo chat | Phase 13 | COMPLETE (`docs/03-engineering/build-phases/phase-13`) |
| 15 Rooms and activities | Phase 14 (activities, ready to commit) + Phase 15 (rooms, invitations, shared media) | 14 done; **15 next** |
| 16 Shared moments | Phase 16 (moments, Duo lifecycle) | Planned |
| 17 Notifications | Phase 18 (notifications, settings) | Planned |
| 18 Payments | Phase 19 (Razorpay) | Planned |
| 19 Safety and account controls | Phase 11 (block, report, moderation core) + Phase 16 (lifecycle) + **added**: deactivation and account deletion (Phase 18) | Partly done |
| 20 Admin | Phase 20 | Planned |
| — | Phase 17 (Confessions, MW-034, a launch blocker) | Kept: it's in the product, though the pasted brief doesn't list it |

**Decision:** keep this run's numbering. Commits, docs and the registers
already use it. Every requirement of the pasted brief is mapped into it
(section 6). Its final deliverables are added to this run's list (section 7).

## 3. Audit: Matching (pasted Phase 11)

Traced: Discover → `POST /v1/likes` → `likes.service.like` → `likes`,
`quota_periods`, `matches`, `duo_members`, `outbox_events` → `match:new` →
the app's `likeProfile` → the Match Moment → `/duo/:matchId`.

| Requirement | Finding | Evidence |
|---|---|---|
| Server-authoritative | Yes. The like, the quota and the match are decided in one transaction; the app only shows the outcome | `likes/service.py` |
| A likes B, B likes A → exactly one match | Yes: unique `(user_low_id, user_high_id)` with an ordered-pair CHECK; `INSERT … ON CONFLICT DO NOTHING` | `test_a_mutual_like_is_a_match` |
| Simultaneous mutual likes | Safe: a per-pair advisory transaction lock; the student's row is locked `FOR NO KEY UPDATE`, so two people can't deadlock | `test_liking_each_other_at_the_same_moment_is_one_match` |
| Duplicate Duo | Impossible: the Duo is the match (same id); `duo_members` upserts | `test_a_match_opens_a_duo_for_both` |
| Retry / idempotency | `Idempotency-Key` is required; a replay returns the first response; the same key with another body is refused; liking again costs nothing | `test_a_retry_never_spends_twice`, `test_idempotency_keys_are_required_and_bound_to_the_request`, `test_liking_someone_again_costs_nothing` |
| Duplicate notifications / Match Moments | One `match.created` outbox event per match made (one more on a re-match); the Match Moment comes from the like's own response, so a retry replays the same outcome | `test_matching_again_after_an_unblock_starts_the_duo_afresh` counts the events |
| Blocked | Blocked people are invisible both ways (404); a block ends the Duo | `test_blocks_work_both_ways_across_every_endpoint` |
| Restricted | A suspended student disappears (their Duos 404) until restored; a ban ends their Duos | `test_a_suspended_partner_disappears_until_restored`, `test_a_ban_ends_their_duos` |
| Deleted account | **Not implemented** (no deletion flow yet). Planned: Phase 18 (deletion request) with Phase 16's lifecycle job | F-4 |
| Unmatch | Ends the Duo for both, idempotent, members only (outsider 404). The pair doesn't meet again in Discover (any match row excludes them) | `test_unmatching_ends_it_for_both` |
| Quota race | `UPDATE … WHERE used < allowance` + CHECK | `test_simultaneous_likes_never_overspend` |
| Frontend | The like's outcome drives the Match Moment; no local mock. Matches and the Duo come from the server | `e2e/likes.spec.ts`, `e2e/journey.spec.ts`, `e2e/duos.spec.ts` |

**Verdict: COMPLETE and production-grade**, with one defect:

- **F-1 (P2, privacy and correctness): a re-match revives the old Duo's
  content.** After a block is lifted, liking again re-activates the same match
  row, so the Duo has the same id. Its old messages, activity runs and moments
  come back for both members. That breaks BR-31 ("the old Duo stays gone") and
  decision D6. Nothing leaks to a third party: both members had that content.
  - **Fix:** Phase 16 deletes Duo content when a Duo ends (D6, with a legal
    hold for content an open report references). A re-match then starts empty.
  - Phase 16 adds a test: block, unblock, match again, and both see an empty
    Duo.

## 4. Audit: Matches (pasted Phase 12)

| Requirement | Finding |
|---|---|
| One authoritative source | **Partly.** Active matches come from `GET /v1/matches`, with each Duo's conversation and activity summaries. **Past matches don't**: the server lists active matches only, and "Past matches" shows Duos that ended *on this device*. The sections (New / Active Duos / Conversations) are computed on the device from the server summaries **plus** moments and invitations kept on the device (F-2) |
| Pagination | The API pages (an encrypted cursor; tested). The app reads every page at once to reconcile ended Duos. Fine at campus scale, but it's not lazy (F-3) |
| Authorization | Only a student's own matches; another's match id is 404 (tested) |
| Unmatch | Confirmed in the UI; ends the Duo for both; `duo:ended` reaches the other live |
| Empty states | Present for no matches, no likes and each section |
| Loading and error | Likes-you has loading, error and retry. **The matches refresh fails silently**: the page keeps showing the device's last copy with no error and no retry (F-3) |

**Verdict: PARTIALLY COMPLETE.**

- **F-2 (P2):** the sections and past matches are partly the device's.
  - **Fix (Phase 16):** the server returns the sections (and past matches,
    with what a past match may still show under D6).
  - Moments and invitations become the server's (Phases 15–16), so nothing on
    the device decides a section.
- **F-3 (P3):** no visible error or retry when the matches list can't load.
  - **Fix (Phase 16):** a loading state on first load, and an error with
    "Try again". Paging stays complete for reconciliation, documented.

## 5. Other findings

- **F-4 (P1 for launch): account deletion and deactivation don't exist.**
  Pasted Phase 19 asks for both.
  - Plan (Phase 18): deactivation hides the student everywhere and pauses
    their Duos; a deletion request ends Duos (Phase 16's job), deletes the
    profile, photos and content, keeps what law and safety need (payments,
    audit, held reports), then deletes the account.
- **F-5 (decision): push notifications.** Decision D9 (default taken) says no
  web push in this run; the pasted brief says implement push "where supported
  by current product distribution" (the web app supports Web Push).
  Re-decided at Phase 18 and recorded in `DECISIONS.md`.
- **F-6: music and film playback.** D5 (no licensed provider; the labelled
  demo catalogue) agrees with the pasted brief's rule not to claim streaming
  without a legitimate playback source. Phase 15 records the provider research
  (official terms) that backs it.
- **Stale Phase 1–10 findings:** M-22 (a simulated Duo partner) and MW-032 are
  resolved by Phases 13–14. The Phase 1–10 register marks MW-032 closed.

## 6. Plan changes from the pasted brief

| Phase (this run) | Added scope |
|---|---|
| 15 | Provider research for music and films recorded; invitations to an activity (not only a room); "already active session" handling |
| 16 | F-1 (content wiped when a Duo ends, so a re-match starts empty); F-2 and F-3 (the Matches page fully from the server, with loading, error and retry); structured moment payloads |
| 18 | Account deactivation and deletion (F-4); the push decision (F-5); notification preferences per category |
| 19 | The pasted brief's payment security tests: tampering, a fake callback, duplicate webhooks, refunds, failed renewal, invalid signatures |
| 20 | Roles: only what operations need (moderator, support, finance, admin), MFA, a role-scoped user view, an audit log on every sensitive action |

## 7. Final deliverables (after Phase 20)

From both briefs, in `docs/03-engineering/build-phases/phase-11-20/`:

- `PHASE_11_20_MANUAL_WORK_FINAL.md`
- `PHASE_11_20_MOCK_ELIMINATION_REPORT.md`
- `PHASE_11_20_COMPLETION_MATRIX.md` and `PHASE_11_20_PRODUCTION_READINESS_MATRIX.md`
- `PHASE_11_20_CROSS_PHASE_REGRESSION.md`
- `PHASE_11_20_PRODUCTION_CODE_AUDIT.md`
- `PHASE_11_20_API_COVERAGE.md`
- `PHASE_11_20_DATABASE_FINAL_AUDIT.md`
- `PHASE_11_20_REALTIME_FINAL_AUDIT.md`
- `PHASE_11_20_SECURITY_FINAL_AUDIT.md`
- `PHASE_11_20_PERFORMANCE_REVIEW.md`
- `PHASE_11_20_FINAL_GAP_REPORT.md`
- `DECISIONS.md`

## 8. Blockers

None for continuing.

Launch blockers outside code, already in the registers:

- the provider accounts (SES production access, Razorpay KYC);
- legal and policy decisions (D1–D11, the retention period);
- MW-033 (the intent filter) and MW-034 (Confessions, until Phase 17).
