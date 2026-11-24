# Phase 5 gate — College verification

**Status: COMPLETE** (2026-09-25)

| Gate item | Evidence | Result |
|---|---|---|
| Server-side allow-list | `CollegeDomain` rules in `colleges/service.py`; codes refused before anything is stored or sent | ✅ |
| Google `hd` + `email_verified` | `require_google_college`; personal, other-Workspace and consumer accounts refused | ✅ |
| Membership and verification records | One `college_memberships` row per user; an append-only `college_verifications` row per sign-in; audit | ✅ |
| Member-only authorization | `CurrentMemberDep` (403 `college_verification_required`), used by `/v1/me/college` and by later phases | ✅ |
| Launch data and management | Migration `5b0c8e1d2a47`; CLI with validation and audit | ✅ |
| Frontend on server decisions | Client domain check removed; session guarantees a college; "not a college account" from the server | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff (lint + format), mypy strict (87 files) | clean |
| pytest | **223 passed** |
| eslint, `tsc -b` (app, node, e2e) | clean |
| Vitest | **36 passed** |
| Playwright (Edge, real API, Postgres, Valkey, Mailpit; hermetic) | **9 passed**, no console errors |
| OpenAPI + generated types | regenerated (12 paths) |

## The 16 conditions

| # | Condition | Phase 5 |
|---|---|---|
| 1 | Backend | ✅ colleges module, CLI |
| 2 | Database | ✅ Phase 2 tables; launch-college migration |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI |
| 4 | Frontend | ✅ session college, server-driven errors |
| 5 | Mock replaced | ✅ `DomainCollegeVerificationService` removed |
| 6 | Loading states | ✅ unchanged flows ("Sending code…", "Verifying your college account…") |
| 7 | Empty states | ✅ n/a beyond Phase 4 (the college list is public and informational) |
| 8 | Error states | ✅ non-college email (join and login wording), non-college Google account, deactivated domain, legacy session |
| 9 | AuthN / AuthZ | ✅ `CurrentMemberDep` |
| 10 | Validation | ✅ exact domains; CLI slug and domain validation; consumer domains refused |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ all Phase 1–4 suites pass (auth tests now run against a test college) |
| 14 | Docs | ✅ this folder; MW-017 |
| 15 | No TODO | ✅ |
| 16 | No fake-data fallback | ✅ no local college decision remains |
