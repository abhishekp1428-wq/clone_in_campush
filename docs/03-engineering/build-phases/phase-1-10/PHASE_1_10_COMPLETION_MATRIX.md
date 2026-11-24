# Phase 1–10: completion matrix

Statuses: `NOT STARTED`, `IN PROGRESS`, `BLOCKED`, `COMPLETE`.

Every engineering column is `COMPLETE` for all ten phases. **Manual Setup** is
the external work in [MANUAL_WORK_REQUIRED.md](MANUAL_WORK_REQUIRED.md): code
can't do it, and none of it has been done yet, so it reads `NOT STARTED`
everywhere. Each phase's evidence is in its `DONE.md`.

| Phase | Backend | Database | API | Frontend | Tests | Security | Mocks Removed | Docs | Manual Setup | Status | Blocking Issue |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1. Backend foundation | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-001–005) | COMPLETE | Deploying staging needs MW-001–005 |
| 2. Database | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-006) | COMPLETE | Staging database roles (MW-006) |
| 3. Configuration and environments | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-007–009) | COMPLETE | Secrets, CI access and the domain (MW-007–009) |
| 4. Authentication | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-010–016) | COMPLETE | Email in staging needs SES (MW-010, MW-012); production needs SES production access and the CSP (MW-011, MW-016) |
| 5. College verification | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-017, only for more campuses) | COMPLETE | None (the launch college is in a migration) |
| 6. Human / liveness verification | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-018–020) | COMPLETE | A live Rekognition check needs MW-018; production needs the threshold and legal notice (MW-019, MW-020) |
| 7. Profile and 16-step onboarding | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-021) | COMPLETE | The field-encryption key secret (MW-021) |
| 8. Media / photos | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-022–027) | COMPLETE | The S3 bucket and task role (MW-022, MW-023); production moderation policy and CSP (MW-024, MW-025) |
| 9. Discover | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-028, 029, 033) | COMPLETE | Before production: a reports owner (MW-028) and two product decisions ("Show me", MW-029; the intent filter, MW-033) |
| 10. Likes / quotas | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | COMPLETE | NOT STARTED (MW-030–032) | COMPLETE | Public launch: real Duos (MW-032). Selling Crush+ needs payments (MW-030; a Free-only launch doesn't) |

## Cross-phase

| Item | Status | Evidence |
|---|---|---|
| Final cross-phase regression | COMPLETE | [PHASE_1_10_CROSS_PHASE_REGRESSION.md](PHASE_1_10_CROSS_PHASE_REGRESSION.md): the journey spec, every scenario in the brief, all suites green |
| Final production code audit | COMPLETE | [PHASE_1_10_PRODUCTION_CODE_AUDIT.md](PHASE_1_10_PRODUCTION_CODE_AUDIT.md): A-01 to A-17, fixed or tracked |
| Mock elimination | COMPLETE for Phases 1–10 | [PHASE_1_10_MOCK_ELIMINATION_REPORT.md](PHASE_1_10_MOCK_ELIMINATION_REPORT.md): no mock left in any Phase 1–10 path. The Duo, Duo media and Confessions are still previews (MW-032, MW-034) |
| Manual work, final checklist | COMPLETE (the checklist); the work itself NOT STARTED | [PHASE_1_10_MANUAL_WORK_FINAL.md](PHASE_1_10_MANUAL_WORK_FINAL.md): A 17, B 12, C 5 |
| React Router 7 upgrade (A-15) | NOT STARTED | Two moderate advisories that aren't reachable today; upgrade before production |

## What stands between this and each environment

| Environment | Blocked by |
|---|---|
| Local development | Nothing: `docker compose up -d`, migrate, `media setup-local-bucket`, run; `seed dev` for classmates |
| CI | Nothing: the workflows run the backend, frontend and E2E suites against service containers |
| Staging | Group A of the manual checklist (17 items: AWS account resources, secrets, domain, SES, IAM, S3) |
| Production (public launch) | Group B (12 items), including three product or engineering blockers outside Phases 1–10: real Duos (MW-032), Confessions (MW-034) and the intent-filter decision (MW-033) |
