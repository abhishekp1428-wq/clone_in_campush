# Phase 15: Security review

**Can someone else read or change a Duo's rooms?**
No.
- Every endpoint and the `media:command` socket command run the Duo check
  (404 for anyone else, 410 once it ended).
- Live events go to the Duo's two members only, by user id.
- Events for a Duo that has ended since are dropped.
- Another Duo's queue item can't be selected (404, tested).

**Can the client set a server-owned value?**
No:
- every track and film id is checked against the catalogue package;
- the server stamps the time of every playback change, gives the version and
  records who made it;
- positions are clamped to the track or screening;
- only the invited member answers an invitation;
- the room of an invitation's activity is the server's mapping;
- "That scene…" is only for the film being watched;
- the member is the session's student.

**Can requests race or repeat?**
- Playback commands lock the state's row: two at once get consecutive
  versions, and both members end with the later one (tested).
- Two `next` commands for the same ended song move on once (tested).
- Two members adding songs at once get distinct positions (the Duo's lock).
- Two first looks at a Duo add the starter songs once (`ON CONFLICT`).
- One pending invitation per room is a unique index. Inviting again returns
  the pending one; crossing invitations are refused.
- Answering again with the same answer returns it.
- A reaction is one row per member; both reacting keeps one moment (unique
  per source).
- The expiry job is an `UPDATE … WHERE status = 'pending'`: several workers
  can't expire one invitation twice.
- Live events may arrive twice; the app keeps the higher version and merges by
  id.

**Rate limits** per student:
- reads, 120 a minute;
- media commands, 120;
- reactions, 60;
- invitation answers, 60;
- queue additions, 30;
- invitations, 20.

The socket's own limit (60 messages in 10 s) also covers `media:command`.

**Privacy.**
- Nothing in the rooms is shown outside the Duo.
- Queue items, reactions and playback are ids and keys, never free text.
- Outbox events carry ids; the gateway builds each member's view at delivery.

**Media rights.**
- Nothing licensed is played or streamed: the catalogue is fictional and made
  on the device (D5, [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md)).
- Sound starts only after the student taps play.

**What could still go wrong.**
- If both members leave the Duo while it plays and neither app says pause
  (the browser was killed), the shared state stays "playing". A later visit
  shows it clamped at the end of the song; the next play moves on. Nothing
  leaks.
- Floating emoji in the Movie Room (😂 ❤️ 😮) are visual only, on the
  device that tapped them. They aren't sent.
