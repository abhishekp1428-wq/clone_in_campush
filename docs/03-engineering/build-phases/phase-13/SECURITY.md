# Phase 13: Security review

**Can another user read or act on this Duo's messages?**
No. Every endpoint, and the `typing` command, runs the Duo check (404 for
anyone else, 410 once ended). Live events go only to the Duo's two members,
by user id.

**Is message text protected?**
- It's encrypted at rest with `FieldCipher`, bound to the Duo's id (tested: the
  stored bytes don't contain the words).
- It's never logged.
- It's never in an outbox event: those carry ids, and the text is read from the
  database when it's delivered (tested). It crosses Valkey pub/sub in transit
  only, to the two members; pub/sub keeps nothing.
- It's never in an audit row, except that viewing a reported message is itself
  audited (who looked, which case), without the text.

**Can the client change a server-owned value?**
No:
- the server assigns `seq`;
- a read point only moves forward, and never past the last message;
- the sender is the session's student;
- `from` is computed for the reader.

**Can a request be replayed or duplicated?**
- A retried send returns the same message: the client id is unique per Duo and
  sender, and a different text with the same id is refused.
- Reactions and read points are idempotent.
- Live events may arrive twice (at-least-once delivery); the app merges them
  by id.

**Can rate limits be bypassed?**
Per student:
- sending: 30 a minute;
- reacting: 60 a minute;
- reading: 240 a minute;
- typing: at most every 3 s per connection per Duo, and the socket's own limit
  applies too.

**Can a blocked student reach the blocker?**
No. A block ends the Duo: sends and reads get 410 over REST, the socket leaves
the room, and a message sent just before the block isn't delivered after it
(the handler drops events for a Duo that has ended).

**Can private content leak?**
- A report hides a message from the reporter only. The reporter isn't revealed.
- A moderator sees message text only through a case, and each view is audited.
- Read receipts are reciprocal (D4), so a student with receipts off learns
  nothing about the other's reading either.

## Found and fixed during this phase

| Finding | Fix |
|---|---|
| Messages saved on the device by earlier builds include the simulated partner's replies, written under a real student's name | Dropped when read; messages are never saved on the device now |
| The simulated partner replied, typed and reacted under a real student's name | Removed: replies, typing and reactions are real |
| A message sent just before a block could be delivered after it | Chat events for an ended Duo are dropped |
