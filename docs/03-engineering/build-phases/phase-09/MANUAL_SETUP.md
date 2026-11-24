# Phase 9 manual work

No infrastructure changes. Discover uses the existing database, Redis (undo) and the field-encryption keyring (cursors, MW-021). Two decisions need owners before production.

## MW-028: reviewing reports until the moderation tool exists

Reports land in `reports` with `status = open`. The reported person disappears from the reporter's Discover, but nothing else happens automatically, and there is no admin screen yet (Phase 0 schedules the admin tool later).

Before production, someone must own reviewing them. Until the tool exists, a read-only query as the migrator role:

```sql
SELECT r.created_at, r.reason, r.detail, p.username AS reported, r.status
FROM reports r JOIN profiles p ON p.user_id = r.subject_user_id
WHERE r.status = 'open' ORDER BY r.created_at;
```

To act on a report, suspend the account (`users.status = 'suspended'`, which removes them from everyone's Discover). Then set `reports.status` to `actioned` or `dismissed`, and record the decision in the audit log. Agree the review cadence (e.g. daily) and an escalation path for harassment or safety reports.

## MW-029: "Show me" and identities (product decision)

"Show me" is a one-way choice, as the app has always had it:

- "Women" shows students whose identity is *woman*.
- "Men" shows *man*.
- "Everyone" shows everyone.

Students who are non-binary, self-describe or keep their identity private therefore appear only to viewers who chose "Everyone" (the default). Before production, product (and ideally the community it serves) should confirm this. Alternatives include two-way matching of preferences, or letting each student choose which "Show me" groups include them.
