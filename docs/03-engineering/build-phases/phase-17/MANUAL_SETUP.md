# Phase 17 manual setup (confessions wall)

**None.** No new environment variable, provider or account.

Deploying it needs the ordinary application deploy plus migration
`b4d9f0a71c62`, which widens `reports.subject_type` and
`moderation_cases.subject_type` and adds the confession indexes. Without that
migration, reporting a confession fails at the database.

## Operational note

The wall feeds the same moderation queue as every other report
(`/v1/admin/cases`), so the people named in MW-035 cover it. Decision D8
auto-hides a post once three students report it; that happens without an
operator, and the case still appears in the queue for review.
