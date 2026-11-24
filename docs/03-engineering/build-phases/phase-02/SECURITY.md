# Phase 2 security review

| Question | Answer |
|---|---|
| Can another user access this user's resource? | Enforced in services (Phases 4+). The schema supports it: every owned row has an owner FK, and ids are unguessable UUIDv7 |
| Can the client modify a server-owned value? | Server-owned columns (`human_verified_at`, `college_memberships`, `quota_periods.used`, `entitlements`, `matches`) have no client write path. The schema enforces invariants the client can't break (`used <= allowance`, unique pairs) |
| Replay / duplication? | Unique constraints make duplicates impossible: likes, matches, auth identities, reports per reporter+subject, one job per asset, liveness provider session per provider. `idempotency_keys` stores replayable responses |
| Private fields leak? | Red flags and drafts are in the `private` schema, encrypted (Phase 7), behind an import allow-list (tested). No public table has private columns (tested). `birth_date` is never in a public DTO (Phase 7/9 contract tests) |
| Sensitive values at rest | OTP codes: HMAC only. Session tokens: SHA-256 only. IP addresses: hashed (`ip_hash`). Red-flag free text: encrypted |
| Privilege escalation? | No roles in the schema yet; admin actions come later. `users.status` limits suspended/deleted accounts (enforced by the session check, Phase 4) |
| Database access | The application user needs DML on `public` and `private`. Migrations need DDL. Recommendation for staging/production: a separate migration role (owner) and a runtime role (DML only), see MW-006 |
