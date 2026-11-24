# Phase 10 implementation

## Backend: `app/modules/likes`

| File | Role |
|---|---|
| `service.py` | Plans, the effective plan, quota periods, idempotency, the like transaction, matches, unmatch |
| `router.py` | `GET /v1/plans`, `GET /v1/me/like-quota`, `POST /v1/likes`, `GET /v1/matches`, `POST /v1/matches/{id}/unmatch` |
| `schemas.py` | `PlanOut`, `LikeQuotaOut`, `LikeRequest`, `LikeResult`, `MatchOut` |
| `admin.py` | Operator plan grants: `grant`, `revoke`, `show` (CLI `plans grant`, `plans revoke`, `plans show`) |

It uses the Phase 2 tables `plans`, `entitlements`, `quota_periods`, `likes`, `matches` and `idempotency_keys`, so there is no new migration. From Discover it reuses `visible_account` (who can be seen), `visible_rows`, `traits_of` and `cards`, so a match's card is exactly a Discover card.

### The plan a student is on

`effective_plan(user, now)` is the plan of the student's active entitlement (`valid_from <= now < valid_until`, not revoked, plan active), latest-ending first. Otherwise it's the default plan (Free). Entitlements come only from `admin.grant` today (source `admin_grant`, audited `plan.granted` / `plan.revoked`). Payments will write the same table later.

### Periods, server time and reset

- All times are the server's UTC clock (`datetime.now(UTC)`). The device's clock and timezone are never used.
- A **period** is a duration, not a calendar week: 7 days for weekly plans, 30 days for monthly plans (`PERIOD_LENGTH`).
- A period **starts with the first like after the previous one ended**. A student who is away doesn't lose likes to a clock that kept running. Reading the quota never starts a period: before the first like, `GET /v1/me/like-quota` shows the full allowance from now.
- **Reset**: when `period_end` passes, the next like opens a new period with the full allowance. Nothing runs on a schedule, and there is no job to miss.
- **Plan change** (a grant starts, expires or is revoked): the like finds an open period for a different plan, closes it (`period_end = now`) and opens a new one with the new plan's allowance. Likes already used on the old plan don't carry over.
- The app shows `periodEnd` as a day in the student's own locale and timezone (`formatResetDay`), and asks the server again when it passes.

### The like transaction (`service.like`)

1. `SELECT … FROM users WHERE id = :student FOR NO KEY UPDATE` serialises one student's likes. `NO KEY UPDATE` still lets other transactions insert rows that reference the student (a like *of* them, a match), so two students liking each other can't deadlock.
2. **Idempotency**: `(user_id, "likes", key)` in `idempotency_keys`. A stored, unexpired key with the same request hash returns the stored response. A different request under the same key is `422 idempotency_key_reused`. Expired keys of this student are deleted here, so the table holds at most a day of each student's requests.
3. `visible_account`: the person must be someone the student can see (same campus, active, verified, finished profile, a photo, no block either way, not reported by the student). Otherwise `404 profile_not_found`.
4. A **pair lock** (`pg_advisory_xact_lock` on a hash of the two account ids, lower id first) serialises the pair's likes. Two people liking each other at the same moment are handled one after the other, so the second sees the first like.
5. A pass on them is `409 already_passed` (BR-27: undo first).
6. An **existing like** spends nothing (BR-24).
7. Otherwise `_period_for_like` finds or opens the period, and `_spend` runs `UPDATE quota_periods SET used = used + 1 WHERE id = :p AND used < allowance RETURNING used`. No row means none are left: the outcome is `no_likes`, it is remembered under the key, and nothing else is written (BR-23). The table's `CHECK (used <= allowance)` would reject an overspend even if this code were wrong.
8. The like is inserted. If they already like the student, `_make_match` inserts the ordered pair (`ON CONFLICT DO NOTHING` on the pair's unique index). A pair whose match ended after a block was lifted and both liked again is made active again.
9. The response (outcome, quota, match id) is stored under the key and committed with everything else, in one transaction.

After a like that spent, the router forgets the student's undoable pass (a like is a decision; BR-27).

### Limits

- `POST /v1/likes`: 120 requests a minute per student (the Redis fixed window of Phase 4, bucket `likes`). The quota is the real limit; this only bounds abuse, such as spamming at zero.
- `GET /v1/matches`: 50 a page, newest first, keyset on `(created_at, id)`. `nextCursor` is encrypted with the field cipher (purpose `matches-cursor`) and bound to the student, the same way as Discover's cursor. A tampered or foreign cursor is `400 cursor_invalid`. The app reads every page, because a match missing from the list ends its local Duo.

### Operators: granting a plan

```text
python -m app.cli plans grant  --email <student> --plan crush_plus_weekly --days 30 --note "<why>"
python -m app.cli plans revoke --email <student>
python -m app.cli plans show   --email <student>
```

Grants are for paid plans only and last 1–366 days, and each grant and revoke is audited (the grant with its note). See MW-031.

## Frontend

| Where | Change |
|---|---|
| `services/likes/` | `LikesService` and `HttpLikesService`: `like` (a fresh `crypto.randomUUID()` key per tap, reused by up to two retries), `quota`, `matches`, `unmatch` |
| `state/AppProvider.tsx` | `likeQuota` comes from the server once the profile is loaded, and is fetched again at `periodEnd` (and every 15 s after a failure). `likeProfile` is async and returns the server's outcome. `refreshMatches` loads the server's matches, keeps a local Duo for each and ends local Duos with no server match (except one made while the list was on its way). `unmatch` calls the server |
| `state/social.ts`, `state/persistence.ts` | The device keeps no likes, quota or plan. Stored state from older builds is read without them. A stored plan only means the plan step was done (`planStepDone`) |
| `pages/Discover.tsx` | A like removes the card and sends the like. Likes in flight are hidden from refills. On `noLikes` the card comes back and the out-of-likes sheet opens. `matched` shows the Match Moment. An error brings the card back with a toast |
| `pages/Matches.tsx` | Loads the server's matches on open. "Likes you" is the server's list, and liking back is the same server like |
| `DiscoverHeader`, `LikesSheet`, `Plan`, `Profile` | Show the server's count, allowance and refill day, with "Checking your likes…" until it arrives |
| `PlanScreen`, `Plan` | Choosing a paid plan says it "isn't available yet. Payments open soon." Onboarding always starts on Free, and the Plan page has no switch button |
| `config/plans.ts` | Display copy only, kept equal to the server's table by `test_plan_catalogue.py` |
| `lib/likeQuota.ts` | Only wording (`likesLeftLabel`, `formatResetDay`); `quotaResetsAt` is gone |
| `components/plan/PlanCard.tsx` | A short accessible name ("Crush+, ₹29 / week, 25 likes / week") described by its tagline and features |

The app still skips the request when the server's last count was zero: that only saves a request, and the server refuses a like at zero either way.
