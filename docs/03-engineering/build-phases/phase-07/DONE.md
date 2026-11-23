# Phase 7 gate — Profile + 16-step onboarding

**Status: COMPLETE** (2026-09-25). Photos are the Phase 8 exception, listed in [MOCK_AUDIT.md](MOCK_AUDIT.md).

| Gate item | Evidence | Result |
|---|---|---|
| Complete onboarding survives a browser restart | E2E: finish all 16 questions → reload → new browser context → profile shown | ✅ |
| Profile data comes from the backend | `AppProvider` builds `currentUser` from `/v1/profile/me`; the local profile is no longer written or read | ✅ |
| Public profile separate from private preferences | Three DTOs; the private allow-list; response tests | ✅ |
| No production profile state depends on a mock or local repository | Own profile, onboarding progress, usernames and edits are all server-backed. Photos move in Phase 8; other students' profiles are Phase 9 (Discover) | ✅ (photos → Phase 8) |
| Resume after closing the browser, and on another device | E2E | ✅ |
| Server-side validation of every rule | 40 invalid and 17 boundary cases | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff, mypy strict (117 files) | clean |
| pytest | **375 passed** |
| eslint, `tsc -b` | clean |
| Vitest | **51 passed** |
| Playwright (Edge, hermetic) | **15 passed** |
| Alembic check (models = migrations) | clean |

## The 16 conditions

| # | Condition | Phase 7 |
|---|---|---|
| 1 | Backend | ✅ profiles module, rules, catalogue, encryption |
| 2 | Database | ✅ Phase 2 tables + three-prompt migration |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated types |
| 4 | Frontend | ✅ onboarding, Edit profile, session, usernames |
| 5 | Mock replaced | ✅ local profile, local drafts, `LocalUsernameService` |
| 6 | Loading states | ✅ progress loading, "Saving…" on confirm and Edit profile, username checking |
| 7 | Empty states | ✅ new student starts at the intro; no-profile → onboarding |
| 8 | Error states | ✅ progress load failure (retry), 422 → reopen the question, 409 already complete or version conflict, network |
| 9 | AuthN / AuthZ | ✅ verified student on every endpoint; own-profile only; blocks honoured |
| 10 | Validation | ✅ server rules + bounded bodies |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ all earlier suites (the auth E2E now uses a real server profile) |
| 14 | Docs | ✅ this folder, ENVIRONMENT.md, SECRETS.md, MW-021, Help and Privacy pages |
| 15 | No TODO | ✅ |
| 16 | No fake-data fallback | ✅ |
