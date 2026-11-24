# Phase 11: Done

Checked on 2026-09-26.

## The 17 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: the `duos` and `moderation` modules, `infra/outbox`, account status, the migration |
| 2 | Database | Done: migration `8d2f5a1c7e93` (upgrade and downgrade; rebuilt from base in every pytest run); `alembic check` is clean |
| 3 | API contract | Done: [API.md](API.md), OpenAPI (43 paths), regenerated frontend types |
| 4 | Frontend integration | Done: `duoService`; the Duo's id is the server's; seen and mute are the server's; the snapshot is checked on opening; reports from a Duo are `duo` reports |
| 5 | Mock/local replaced | Done for this phase's domain: the device's `duo-<profileId>` ids and the `matchIds` map are gone, and seen and mute moved to the server. The Duo's contents stay local until Phases 12–16, as planned |
| 6 | Loading states | The Duo opens from the device at once, and the server's answer settles it |
| 7 | Empty states | Unchanged. An ended or unavailable Duo shows "Couldn't find this Duo." |
| 8 | Error states | A failed mute moves the switch back and says so; a failed seen is retried on the next look; 410 ends the Duo on the device; 404 re-reads the matches |
| 9 | Authentication and authorisation | Done: every endpoint needs a verified student; Duos need membership plus the interaction policy |
| 10 | Server validation | Done: report subjects, seen bodies (no client time), mute, operator reasons |
| 11 | Security | Done: [SECURITY.md](SECURITY.md) |
| 12 | Automated tests pass | Done: pytest 579, Vitest 89, Playwright 20 ([TESTING.md](TESTING.md)) |
| 13 | Regression | Done: full pytest, Vitest and Playwright runs |
| 14 | Documentation | Done: this folder, the backend README, `frontend/ARCHITECTURE.md`, the Privacy page, and the Phase 11–20 manual-work register and decisions |
| 15 | No TODO left | None in Phase 11's code |
| 16 | No silent fallback to fake data | None: every Duo call is the server's, and a failure is shown or retried, never faked |
| 17 | Nothing simulated speaks for a real student in this phase's feature | Membership, seen, mute, reports and endings are real. The simulated partner inside the Duo is Phases 12–14's to remove (MW-032) |

## Phase 11 gate

- Blocked or suspended students can't reach each other through any endpoint
  (`test_blocks_work_both_ways_across_every_endpoint`,
  `test_a_suspended_partner_disappears_until_restored`).
- A report creates a case (`test_reports_about_one_person_share_a_case`).
- The list of Duos is the server's (`e2e/duos.spec.ts`, `withServerDuo`).

**Status: COMPLETE.**
