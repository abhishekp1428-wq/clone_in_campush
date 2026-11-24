# Phase 5 — College verification

The server decides which college a student belongs to, from an address they have **proven** they control. The browser has no domain list and makes no decision.

| Proof | Membership when… |
|---|---|
| Email code (Phase 4) | the address is on an **active** domain of an **active** college (exact match; subdomains don't count) |
| Google sign-in | the same, **and** the ID token's hosted domain (`hd`) is that domain, **and** the college allows Google sign-in for it. A personal Google account created with a college address has no `hd` and is refused |

Codes are never sent to other addresses. Each successful sign-in updates the student's single `college_memberships` row, appends a `college_verifications` record and writes a `college.verified` audit entry.

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Backend module, launch data, CLI, frontend changes |
| [API.md](API.md) | New and changed endpoints, error codes |
| [SECURITY.md](SECURITY.md) | Rules, and the bypasses they close |
| [TESTING.md](TESTING.md) | Tests added; the E2E suite no longer needs the internet |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | Adding colleges in deployed environments (MW-017) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | Removed and remaining college-related local logic |
| [DONE.md](DONE.md) | Gate evidence |
