# Phase 16 security

## Who can read a Duo's history

`service.moments_page` calls `member_duo` before it reads anything, which is
the same gate `GET /v1/duos/{id}` and every other Duo endpoint uses. It
requires:

- a session (`CurrentStudentDep` → 401 without one),
- an active college membership and a passed live check (403 otherwise),
- that the caller is `user_low_id` or `user_high_id` on the match,
- that the match is not `ENDED` (410),
- that the two can still interact (`can_interact`: not blocked either way, the
  other account not suspended).

A non-member gets `404 duo_not_found`, identical to an id that does not exist,
so the endpoint cannot be used to discover which Duos are real.

Covered by `test_a_moment_is_private_to_the_duo`,
`test_reading_moments_needs_a_session` and `test_an_unknown_duo_is_not_found`.

## What the response can leak

`SharedMomentOut` is a deliberately narrow DTO: a moment id, a kind, a source
key, a run id and a timestamp. It carries no profile, no name, no answer text
and no red flags. The two risky shapes were considered and rejected:

- **Returning the moment's words.** They are built from a run's answers, which
  for `two_truths` and `guess_me` include what each student wrote. Wording on
  the server would mean deciding, per kind, which of those are safe to echo;
  the app already has the run it is allowed to see, so it words them itself.
- **Returning the partner's id.** The Duo snapshot already says who the partner
  is, and a moment adds nothing, so it does not repeat it.

## Idempotency and forgery

A moment cannot be created through this API at all — there is no write
endpoint. Rows are only written by `moments.keep`, inside the transaction of
the activity or reaction that caused them, with
`ON CONFLICT (match_id, source_key) DO NOTHING`. So:

- a retried answer or reaction cannot duplicate a memory
  (`test_one_source_leaves_one_moment`),
- a client cannot add a moment for something that did not happen,
- a client cannot backdate one: `created_at` is the server's.

## Pagination

`before` is a plain timestamp rather than an opaque cursor, which is safe here
because it is scoped to a Duo the caller is already a member of: the worst a
tampered value does is page the caller's own history differently. It cannot
reach another Duo, because `match_id` comes from `member_duo` and never from
the request.
