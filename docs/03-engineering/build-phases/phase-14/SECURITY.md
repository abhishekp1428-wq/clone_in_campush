# Phase 14: Security review

**Can a member see the other's answer before it's revealed?**
No:
- The server keeps the answers; the app never has the other's answer before
  the reveal (the old client held the partner's hidden answers, M-25; that is
  gone).
- One function, `rules.view`, turns a run into what a member sees, and it adds
  the other member's answer only where the activity reveals it.
- Every response and every realtime event is built by that function.
  `activity:answered` and `activity:ready` carry no answer at all (the set of
  fields is tested).
- Errors don't echo the other's answer.
- The contract test (`tests/activities/test_sealed.py`):
  - Alice answers every kind of activity with marked text.
  - Everything Bob's app receives before the reveal is searched: the run list,
    each run, starting again, a too-early reveal (425), an invalid answer
    (422), the Duo snapshot, the matches list and every socket event. None of
    her answers appears in any of it.
  - The whole debug log is searched too, before and after the reveal.

**Is the answer protected at rest and in transit?**
- It's encrypted with `FieldCipher` (AES-GCM), bound to its run (tested: the
  stored bytes don't contain the words).
- It's never logged.
- It's never in an outbox event: events carry ids, and the gateway reads the
  run when it delivers. Views cross Valkey pub/sub in transit, only to the two
  members.
- Guess Me's right option is the other member's own profile answer, which
  their profile already shows to verified students on campus. It's kept in the
  run's content and returned to a guesser only after they guess.

**Can the client change a server-owned value?**
No:
- the server picks every question and option, and computes each member's
  status;
- it decides reveals, completion and moments;
- a round is answered once, and a closed run takes no answers;
- only the author writes Two Truths statements, and only the other member
  guesses;
- every value is checked against the content package (tracks, films, bingo
  squares, hangout choices);
- the member is the session's student.

**Can a request be replayed, or race?**
- A retried answer (same command id) returns the run; the same id with a
  different answer is refused (422).
- Every change takes the run's row lock. Two final answers at the same moment
  make one "ready" or one "completed", and two reveals make one moment. Both
  are tested with concurrent requests and counted in the outbox.
- Two starts at once make one run (the partial unique index).
- Asking for another movie round twice gives the same round.
- Live events may arrive twice (at-least-once); the app keeps the higher
  `version`.

**Rate limits?** Per student: starting, 60 a minute; answers, reveals and the
other actions, 120 a minute. Answers are small and checked before anything is
stored.

**Blocked, suspended or ended?** The Duo check (`member_duo`) runs on every
call: a block ends the Duo (410), and a suspended partner makes it 404.
Activity events for a Duo that has ended since are dropped. Outsiders get 404.
All of this is tested.

**Anything simulated left?** No. `MockDuoPartnerService`, its scripts, the
partner scheduler and the simulated screening reactions are deleted. Nothing
in the app answers, reacts, invites or appears for the other person.
- Duos saved by earlier builds (with the simulated partner's history) are
  cleared once, and never uploaded.
- "That scene…" no longer claims a shared reaction.
- What still stays on the device until Phase 15 (the queue, the film,
  invitations) is disclosed in the Duo's settings.
