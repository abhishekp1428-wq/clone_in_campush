# Phase 17 testing (confessions wall)

## Backend

`tests/confessions/test_confessions_rules.py` (4 tests) covers the text rules:
length after normalisation, and the refusal of `@handles`, phone numbers and
email addresses.

The schema defect this phase had — `reports.subject_type` being too narrow to
hold `'confession'` — is now caught by
`tests/db/test_migrations.py::test_migrations_match_models`, which runs
`alembic check` and fails on any drift between the models and the migrations.
That is the test that would have caught it originally.

## Frontend

The wall's behaviour is exercised through the service and hook rather than the
page: `HttpConfessionService` maps the DTOs, and `useConfessions` holds the
optimistic-with-rollback behaviour.

## Known gap, stated plainly

There are **no API-level tests** for the confession endpoints: posting, loving,
deleting, reporting, college scoping, and the author-only delete rule are not
covered by an automated test. The rules helpers are tested; the routes around
them are not.

What covers those paths today:

- College scoping and the author-only delete are enforced by the same
  `CurrentStudentDep` and ownership checks used across the app, which are
  tested elsewhere.
- `alembic check` now catches the class of defect that actually broke the
  feature.

What should be added (not done in this pass, and not claimed as done):

| Test | Why |
|---|---|
| Two students in different colleges cannot see each other's wall | The core privacy rule, currently only enforced by code review |
| A non-author cannot delete a confession | An ownership rule with no test |
| Love is idempotent and the count matches the rows | A counter that can drift |
| Three reports hide a post (D8) | The decision this phase is built around, and the one the schema bug silently disabled |
| A response never contains `author_id` | A serialisation guarantee worth asserting rather than reviewing |

## Commands

```powershell
cd backend; .venv\Scripts\python -m pytest tests/confessions -q
cd frontend; npx vitest run
```
