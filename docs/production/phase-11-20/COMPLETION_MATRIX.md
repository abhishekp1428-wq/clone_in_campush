# Phases 1–20 completion matrix

As at 2026-10-17. Statuses are `COMPLETE`, `PARTIAL`, `BLOCKED` or
`NOT STARTED` — never "mostly" or "basically".

The "Was" column is the status the repository's own documentation claimed
before the 2026-10-17 verification pass
([PHASE_16_20_VERIFICATION.md](PHASE_16_20_VERIFICATION.md)); the "Now" column
is what it is after that pass, with the evidence named.

| Phase | Domain | Was | Now | What had to change |
|---|---|---|---|---|
| 1 | Backend foundation | COMPLETE | **COMPLETE** | CI workflow restored (it had been deleted) |
| 2 | Database architecture | COMPLETE | **COMPLETE** | `alembic check` drift fixed: two `subject_type` columns widened, four indexes added (`b4d9f0a71c62`); the stale table-count test corrected |
| 3 | Configuration & environments | COMPLETE | **COMPLETE** | Deployed environments now refuse test-mode Razorpay credentials |
| 4 | Authentication | COMPLETE | **COMPLETE** | **P0** `/auth/demo-login` gated; the `demo_token_` cookie bypass removed; `/auth/session` no longer fabricates a user |
| 5 | College verification | COMPLETE | **COMPLETE** | The synthesised college membership removed from `colleges/deps.py` |
| 6 | Liveness | COMPLETE | **COMPLETE** | The skipped `human_verified_at` check and the fabricated `SUCCEEDED` decision removed; the attempt rate limit enforced again |
| 7 | Profile & onboarding | COMPLETE | **COMPLETE** | No change needed (113 tests passing) |
| 8 | Media / photos | COMPLETE | **COMPLETE** | The presigned-expiry test now states the RustFS limitation instead of failing silently |
| 9 | Discover | COMPLETE | **COMPLETE** | Feed, count and block-list error swallowing removed; the fabricated viewer traits removed |
| 10 | Likes & quota | COMPLETE | **COMPLETE** | The fabricated "7 remaining" quota and the hardcoded plan catalogue removed |
| 11 | Matching | COMPLETE | **COMPLETE** | No change needed |
| 12 | Matches | COMPLETE | **COMPLETE** | The empty-match-list fallback removed |
| 13 | Duo & realtime | COMPLETE | **COMPLETE** | The socket's `demo_token_` bypass and its error fallback removed |
| 14 | Chat | COMPLETE | **COMPLETE** | A test that had been left failing since the settings shape changed is fixed |
| 15 | Activities & rooms | COMPLETE | **COMPLETE** | No change needed |
| 16 | Shared moments | *(no docs; "scheduled")* | **COMPLETE** | **Implemented**: `GET /v1/duos/{id}/moments`, the app's merge, real loading state, and the device no longer stores moments |
| 17 | Confessions | COMPLETE | **COMPLETE** | Reporting a confession made possible at all; `HttpConfessionService` written; the UI made honestly anonymous |
| 18 | Notifications & settings | COMPLETE | **COMPLETE** | **Frontend written from nothing**: service, screen, badge; the `incognito` settings fallback removed |
| 19 | Payments | COMPLETE | **PARTIAL** | **P0** signature bypass closed; orders now created at Razorpay; frontend written. The **monthly** plan is **BLOCKED** on MW-044 and is refused rather than sold |
| 19b | Safety & moderation | COMPLETE | **COMPLETE** | Confession reports can now reach the queue |
| 20 | Admin & operations | COMPLETE | **COMPLETE** | **P0** real TOTP with replay protection; the foreign key that made **every** admin action fail; the fabricated console replaced with a real one |

## Figures

| | |
|---|---|
| Backend tests | **752 passing, 1 skipped** (was 685 passing, **8 failing**) |
| Frontend tests | 138 passing (was 134) |
| Tests added | 67 backend, 4 frontend |
| Migrations added | 3 (`b4d9f0a71c62`, `c7a2e5b84f03`, `e1b6c94d270a`) |
| API endpoints | 90 paths (was 89; `GET /v1/duos/{id}/moments` added) |
| Backend files changed | 28 |
| Frontend files changed | 25 modified, 16 deleted, 14 added |
| Production mocks removed | 6 modules + 22 fabricated-fallback branches |
| `except (OSError, Exception)` handlers | 22 → **0** |
| P0 security defects | **3 found, 3 fixed** |
| `eslint` errors | 2 → 0 |
| Unformatted Python files | 9 → 0 |

## Phase 21+ (not started, and not claimed)

| Domain | Note |
|---|---|
| Email notifications | Only sign-in codes are emailed today |
| Web / native push | No VAPID keys, no service worker, no UI offering it |
| Monthly subscription billing | MW-044 |
| Moments pushed over the socket | The wall loads on open; the activity itself is already live |
| Business metrics / analytics | Nothing measures MRR, penetration or funnels; the dashboards that claimed to are deleted |
| Multi-college rollout | The schema and config support it; only MITS Gwalior is seeded |
