# Phase 5 testing

| Suite | Added or changed |
|---|---|
| `backend/tests/colleges/test_membership.py` | Code eligibility by domain (subdomains and look-alikes refused), deactivated college and domain (including after the code was sent), membership, verification and audit rows, one membership over many sign-ins, college in session and `/v1/me`, Google `hd` rules (personal account, other Workspace, consumer, Google turned off), `/v1/me/college` authorization, public college list |
| `backend/tests/colleges/test_admin.py` | Add college and domains (normalisation), refused domains (consumer, malformed), one college per domain, slug rules, activate/deactivate/Google toggles, and the CLI end to end (`python -m app.cli` entry point) |
| `backend/tests/db/test_migrations.py` | Launch college seeded and reversible |
| `backend/tests/auth/*` | The harness creates a test college (`example.edu`, Google Workspace); Google test tokens carry `hd` |
| `frontend/src/app/session.test.tsx` | A session without a verified college is ended (logout called, Welcome shown) |
| `frontend/e2e/auth.spec.ts` | The server's 403 for a non-college address (no email sent); joining records MITS Gwalior at `/v1/me/college` |

Totals: **pytest 223**, **Vitest 36**, **Playwright 9** (Edge).

**Hermetic E2E:** until Phases 8 and 9 replace the prototype's demo photos (hosted on third-party image sites), the Playwright fixture (`e2e/support/test.ts`) answers external image requests with a local placeholder and blocks any other external request. A DNS hiccup failed three specs on 2026-09-25 before this change; it is the likely cause of the single unexplained failure noted in Phase 4.
