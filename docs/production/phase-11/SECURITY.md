# Phase 11: Security review

**Can another user read or act on this Duo?**
No. Every Duo endpoint, and a report about a Duo, checks membership first and
answers 404 otherwise. The 404 is the same whether the Duo exists or not
(tests: `test_only_its_two_members_can_reach_a_duo`,
`test_a_duo_can_be_reported_by_its_members_only`).

**Can the client change a server-owned value?**
No:
- "Seen" carries no time (a body with `lastSeenAt` is refused as 422), and the
  server stamps its own clock.
- `version`, `end_reason` and a report's case are set by the server only.

**Can a request be replayed or duplicated?**
- A report is unique per reporter and subject, and only a new report joins a
  case.
- Seen and mute set a value, so resending is harmless.
- Outbox delivery is at least once, and handlers must be idempotent (tested
  with a crash between the handler and the commit).

**Can rate limits be bypassed?**
- Per-student limits: seen 240 a minute, mute 60 a minute, reports 30 a day.
- The keys are the account id, not the IP.

**Can an unauthenticated user reach it?**
No: 401 (tested).

**Can a blocked user bypass the block?**
No:
- A block ends the Duo in the same transaction.
- Every Duo request checks `can_interact`.
- Discover, likes, likes received, profile views and matches all use the same
  policy.
- `test_blocks_work_both_ways_across_every_endpoint` runs the check from both
  sides for every endpoint.

**Does the blocked person learn about the block?**
No. They get the same 410 `duo_ended` as for an unmatch. `end_reason` is
stored for moderators only, and the `duo.ended` event carries no reason.

**Can private fields leak?**
- The snapshot's partner is the public card.
- `me` is the requester's own state.
- Reports:
  - the reporter is never returned to anyone;
  - the audit log keeps the reason, never the detail;
  - the CLI shows reporters as a short reference.
- Outbox payloads are ids and states only.
- A failed event records the exception's class name, not its message.

**Can a user escalate privileges?**
There are no moderation endpoints over HTTP. Decisions need the operator CLI
(database access), and each one records the operator and a reason. The admin
console with roles is Phase 20.

**Suspended or banned students**
- Their sessions are revoked, and `resolve_session` refuses inactive accounts
  anyway.
- They vanish from every other student's lists and Duos.
- A ban ends their Duos.
- Restoring someone doesn't restore their sessions.

## Found and fixed during this phase

| Finding | Fix |
|---|---|
| A report from inside a Duo would have hidden the Duo (Matches used Discover's rule, which excludes reported people), and the app would then have ended it on the device | Matches and Duos use `partner_rows`: a report hides someone from Discover only |
| A suspended student's already-open sessions were refused, but lifting the suspension would have revived them | Suspending or banning revokes every session |
| Mute had no request limit | 60 a minute per student |
| Two advisories in React Router 6 (A-15) | 7.18.4; `npm audit`: 0 vulnerabilities |
