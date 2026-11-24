# Phase 2 — Database Architecture

> Gate: [DONE.md](DONE.md)

## Read (Phase 0 inputs)
- The domain model and blueprint: [06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md](../../../05-audits-and-qa/production-audit/phase-0/06_DOMAIN_MODEL_AND_DATABASE_BLUEPRINT.md).
- Business rules BR-01…BR-54, privacy classification, and the uniqueness constraints that close prototype race conditions.
- The frontend types that the schema must serve: `UserProfile`, `OnboardingData`, `DiscoveryProfile`, `DiscoveryPreferences`, `Plan`, `LikeQuota`.

## Plan
1. Base conventions:
   - UUIDv7 primary keys;
   - `timestamptz` with DB defaults;
   - enums as CHECK-constrained strings;
   - deterministic constraint names.
2. Models for **Phases 1–10 only**, grouped by owning module. Later-phase entities (Duo content, messages, subscriptions/payments, notifications) are deliberately not created yet.
3. A `private` PostgreSQL schema for red flags and onboarding drafts.
4. The initial Alembic migration: schema + plans reference data.
5. Database integration tests:
   - migration round-trip and model/migration drift check;
   - constraints and cascades;
   - deferred uniqueness;
   - concurrency;
   - private-data separation, including an import rule.
6. Seed policy and guard.

## Implementation

| Item | Where |
|---|---|
| Base, naming conventions, helpers | `backend/app/db/base.py` |
| UUIDv7 | `backend/app/core/ids.py` |
| Enums | `backend/app/db/enums.py` |
| Models (by module) | `backend/app/db/models/*.py` |
| Migration | `backend/migrations/versions/20260924_0001_initial_schema.py` (revision `f342c288268b`) |
| Alembic env (async, includes `private` schema) | `backend/migrations/env.py`, `backend/alembic.ini` |
| Seed policy | `backend/app/db/seeding.py` |
| Tests | `backend/tests/db/*` |

Documents:
- [SCHEMA.md](SCHEMA.md): every table, key, index and rule.
- [MIGRATIONS.md](MIGRATIONS.md): order, rollback, seeds.
- [TESTING.md](TESTING.md)
- [SECURITY.md](SECURITY.md)
- [MANUAL_SETUP.md](MANUAL_SETUP.md)
- [DONE.md](DONE.md)

## Differences from the Phase 0 blueprint (and why)

| Blueprint | Implemented | Reason |
|---|---|---|
| `User.collegeId` | `college_memberships` (1:1, unique `user_id`) | Users exist from the moment their email is proven (Phase 4). Membership is written separately, only by the verification flow (Phase 5), so the frontend can never set it |
| `Verification` (one table) | `college_memberships` + `college_verifications` (college) and `liveness_sessions` + `users.human_verified_at` (human) | Keeps college and human verification independent, as the brief requires ("keep `college_verified` and `human_verified` separate") |
| `Duo` (= match) | `matches` only | The like transaction (Phase 10) needs the unique pair to prevent duplicate matches. Duo content tables belong to later phases |
| `Interest` / `ProfileInterest` / `Vibe` / … | `profile_selections(category, value, is_custom)` | The option catalogues are product copy maintained as versioned constants; custom answers are free text. One indexed table serves the filters |
| `UserSettings`, `Notification`, `Subscription`, `Payment`, `WebhookEvent`, `Consent`, `DataRequest` | not created | Outside Phases 1–10. Creating unused tables would be placeholder architecture |
| — | `otp_challenges`, `user_sessions` | Server-side authentication (Phase 4) |
| — | `media_processing_jobs` | Durable processing queue for Phase 8 (no extra infrastructure) |
