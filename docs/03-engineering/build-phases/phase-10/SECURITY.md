# Phase 10 security review

## Browser state can't grant likes

| Attack | Why it fails |
|---|---|
| Edit `localStorage` to raise the count or change the plan | The device stores no count, liked ids or plan. The count shown is `GET /v1/me/like-quota`, and every like is decided by `POST /v1/likes`. The E2E clears storage at zero, and the count is still zero |
| Call the API directly at zero (a modified app) | The server answers `no_likes` and saves nothing. The E2E does exactly this |
| Send many likes at once to overspend | The student's row lock serialises their likes, `used < allowance` is checked in the same `UPDATE`, and `CHECK (used <= allowance)` backs it. Ten simultaneous likes with one left spend exactly one (pytest) |
| Replay a like to spend twice, or reuse a key for someone else | The idempotency key returns the first answer, and the same key for another person is `422` |
| Claim a plan | Plans come only from entitlements, which only an operator grant can create today. No endpoint accepts a plan from the client, and the old "Switch to Crush+" button is removed |
| Fake a match | Matches are created only inside the like transaction, when both likes exist on the server |
| Move the clock | Periods use the server's UTC clock. The device's time only formats the refill day |

## Authorization

- Every route needs a session and a verified student (college membership plus live check). Liking and the matches list also need a finished profile.
- A like targets a **public id**, never an account id. `visible_account` applies Discover's rules: same campus, active, verified, finished, not blocked either way, not reported by the student. Anyone else is `404 profile_not_found`, with the same answer for "doesn't exist" and "can't see", so the endpoint can't be used to probe accounts.
- `GET /v1/matches` returns only the student's own active matches, and only people they can still see. Each card is the public DTO: no account id, email, red flags, identity or scores.
- Unmatching is limited to the match's two people. Anyone else gets `404 match_not_found` (not `403`), so a match's existence isn't revealed.
- The plans CLI runs only inside the deployment (a one-off task with the database secret). There is no admin HTTP endpoint.

## Race safety

- One student: `FOR NO KEY UPDATE` on their `users` row. This serialises their likes without blocking foreign-key checks from other students' transactions, which would otherwise deadlock two people liking each other.
- One pair: a transaction advisory lock on the pair makes simultaneous mutual likes one match, never zero (pytest runs the race three times).
- The match's unique ordered pair `(user_low_id, user_high_id)` means one row per pair, whatever happens.

## Abuse limits

- 120 like requests a minute per student (the quota is the real limit; this bounds spamming at zero).
- Idempotency rows live 24 hours. A student's expired rows are deleted on their next like, and the rate limit bounds how many a day can create.
- The matches list is paged (50 a page), so no response grows with a student's history.

## Logging and privacy

- The like path logs no profile ids, keys or answers. Audit records cover operator grants and revokes (`plan.granted` with the operator's note, `plan.revoked`). Likes themselves are data, not audit events.
- Red flags never enter shared context or cards (Phase 9). The match card is the same DTO.
- No secrets were added: plans and grants need no configuration.

## Residual risk

- **Payments**: none yet (MW-030). When they arrive, entitlements must come from verified provider events (signed webhooks and server-side verification), never from the app's success callback.
- **The Duo** is still local, with a simulated partner (MW-032). A match is real, but nothing a student does in a Duo reaches the other person. The preview also writes replies and answers under the matched student's name, disclosed only in the Duo's settings. That is why MW-032 blocks public launch: the Duo must stay in staging, with testers told, until roadmap Phases 13–17 replace it.
