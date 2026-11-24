# Phase 13: Duo chat

**Status: COMPLETE** (2026-09-28). Roadmap Phase 14.

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal

Real conversations between the two members of a Duo.

## Plan (as carried out)

### Data (migration 0007)

- **`duo_messages`**: one row per message.
  - Columns: the Duo, the sender, the client's message id, the Duo's `seq`,
    the encrypted text, `removed_at` (a moderator's removal) and `created_at`.
  - Unique on `(duo, seq)`, and on `(duo, sender, client message id)`, so a
    retry can't create a second message.
- **`matches.message_seq`**: the last `seq` given out. A send takes the Duo's
  row lock, so two sends at once get distinct, ordered seqs.
- **`duo_members.last_read_seq`**: how far each member has read.
- **`message_reactions`**: at most one per person per message. The emoji are
  stored as keys (`heart`, `laugh`, `sparkles`, `thumbs_up`); the API speaks
  the emoji.
- **`user_settings`**: `read_receipts`, the first setting on the server. The
  rest come in Phase 18.
- Reports can be about a `message`.

### API (MS1–MS4, plus settings)

- `GET /v1/duos/{id}/messages?before=&after=&limit=`: a page in `seq` order.
  - It includes each message's reactions, and how far the other member has
    read (only when both have read receipts on, decision D4).
  - Messages the student reported, or that a moderator removed, are left out.
- `POST /v1/duos/{id}/messages` `{clientMessageId, text}`:
  - 201 with the message, or 200 with the same message on a retry.
  - The text is 1–500 characters after trimming; control characters are
    refused.
  - Limit: 30 a minute per sender.
- `PUT /v1/duos/{id}/messages/{messageId}/reaction` `{emoji | null}`.
- `POST /v1/duos/{id}/messages/read` `{upToSeq}`: read state only moves
  forward.
- `GET` / `PATCH /v1/me/settings` `{readReceipts}`.
- `GET /v1/matches` and the Duo snapshot gain a **conversation summary**: the
  last `seq`, the last message, the unread count, and how far the other member
  has read.

### Privacy

- Text is encrypted at rest with `FieldCipher` (purpose `duo-message`, bound
  to the Duo).
- Text is never logged, and never put in an outbox event. Outbox events carry
  ids; the realtime handler reads the message and sends it to the two members
  only.
- A moderator sees a message only through a case (Phase 20).
- Every endpoint is for the Duo's two members, while the Duo is open and the
  two can interact (block, suspension). Anyone else gets 404; an ended Duo
  gets 410.

### Realtime

- `message:new` goes to both members, relative to each: from "me" or "them",
  with the client id for the sender.
- `message:reaction` goes to both. `message:read` goes to the other member,
  only with reciprocal receipts.
- `typing` is a socket command. It's accepted at most every 3 s per Duo per
  connection, sent to the other member, and never stored.

### Frontend

- `chatService`. A Duo's `messages` are the server's conversation, loaded
  when the chat opens and kept current by the socket. They're no longer saved
  on the device, and messages saved by earlier builds (which include simulated
  replies) are dropped.
- Sending:
  - optimistic "sending", then "sent" (or "failed", tap to retry);
  - a retry resends the same client id;
  - read receipts are shown only when the server reports them.
- `typing…` comes from the other person's real typing.
- The simulated partner's replies, typing and message reactions are removed
  (`pendingReply`, `nextReply`, `messageReaction`, `message_reaction`).
- Matches' sections, previews and unread counts use the server's
  conversation summary.
- Read receipts in Settings are saved on the server.

### Tests

- pytest:
  - a retry doesn't duplicate;
  - concurrent sends get distinct, ordered seqs;
  - paging;
  - reactions;
  - read state and receipts, both ways (D4);
  - blocked and ended Duos refuse sends;
  - outsiders get 404;
  - encryption at rest;
  - reports hide a message from the reporter;
  - a moderator's removal;
  - the realtime delivery of every event.
- Vitest: the chat service and the merge logic.
- Playwright: two browsers chatting both ways, typing, read receipts, and a
  message sent during a network drop that goes through on "tap to retry".
