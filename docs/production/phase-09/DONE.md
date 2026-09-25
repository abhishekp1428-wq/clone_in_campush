# Phase 9 gate: Discover

**Status: COMPLETE** (2026-09-26). Likes and the quota are still on the device until Phase 10, as listed in [MOCK_AUDIT.md](MOCK_AUDIT.md).

| Gate item | Evidence | Result |
|---|---|---|
| Discover contains no production mock profiles | `LocalProfileRepository` and `likesUser` are deleted. The deck is `GET /v1/discovery/feed`. The bundled students only illustrate the landing and Welcome screens | ✅ |
| The candidate set comes from the backend | Eligibility, exclusions, "Show me", filters, order and pages are all server-side. The E2E has three real students | ✅ |
| Shared context comes from server-backed data | Signals are computed on the server from public answers, and the app only words them. The E2E asserts the server's reasons on the card | ✅ |
| Privacy boundaries are enforced | Public DTO only, no red flags, identity or account ids, and no scores or weights. Encrypted owner-bound cursors, random public ids, blocks both ways | ✅ |
| Loading, empty and error states work | Deck skeleton, server empty reasons (`none`, `filtered`, `exhausted`), an error with retry. "Likes you" and the blocked list have loading, error and retry. Report and filter saves show sending and failure | ✅ |
| The brief's tests | Eligible and excluded candidates, blocked users, incomplete profiles, wrong college, pagination, duplicates, filters, shared context, privacy isolation ([TESTING.md](TESTING.md)) | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (148 files) | clean |
| pytest | **515 passed** (was 486) |
| Alembic check (models = migrations; the suite rebuilds from base) | clean |
| Smoke boot | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **73 passed** (was 62) |
| Playwright (Edge, hermetic, real stack) | **17 passed** (new milestone `discover.spec.ts`) |
| OpenAPI export + generated types | regenerated (35 paths) |

## The 16 conditions

| # | Condition | Phase 9 |
|---|---|---|
| 1 | Backend | ✅ `discovery` module (eligibility, ranking, cursors, pass/undo, likes received, blocks, reports, preferences) |
| 2 | Database | ✅ Phase 2 tables + migration `6e1b4d9a2f70` (public ids, report index) |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated types |
| 4 | Frontend | ✅ Discover, filter sheet, Preferences, Matches ("Likes you"), Settings (blocked), report flows |
| 5 | Mock replaced | ✅ bundled candidates, fake mutual likes, local passes, undo, blocks and preferences, the "nothing is sent" report, simulated loading |
| 6 | Loading states | ✅ |
| 7 | Empty states | ✅ server empty reasons; "You haven't blocked anyone"; no "Likes you" rail when there are none |
| 8 | Error states | ✅ deck, likes and blocked-list retries; pass, block and unblock failures toast (a failed pass puts the card back); report send errors; `cursor_invalid` restarts |
| 9 | AuthN / AuthZ | ✅ verified student with a finished profile; own data only; blocks both ways |
| 10 | Validation | ✅ catalogue-only filters, bounded pages and lists, report reason enum and detail length |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ all earlier suites (profiles DTO gains `id`) |
| 14 | Docs | ✅ this folder, MW-028 and MW-029 |
| 15 | No TODO | ✅ |
| 16 | No fake-data fallback | ✅ a feed failure shows an error, never bundled profiles |
