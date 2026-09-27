# Phase 13: Implementation

## Database (migration `3f9c1d7e2b58`, `20260928_0007_duo_chat.py`)

| Change | Why |
|---|---|
| `duo_messages` (`match_id`, `sender_id`, `client_message_id`, `seq`, `body`, `removed_at`) | The conversation. `body` is AES-GCM ciphertext: purpose `duo-message`, bound to the Duo's id, so a row can't be decrypted as another Duo's |
| Unique `(match_id, seq)` and `(match_id, sender_id, client_message_id)` | Order, and a retry can never create a second message |
| `matches.message_seq` | The last seq given out. A send takes the Duo's row lock (`member_duo(lock=True)`), then increments it |
| `duo_members.last_read_seq` | Read state. It only moves forward (`UPDATE … WHERE last_read_seq < target`) |
| `message_reactions` (`message_id`, `user_id`) primary key | One reaction per person per message, stored as a key (`heart`, `laugh`, `sparkles`, `thumbs_up`) |
| `user_settings.read_receipts` (default true) | The first setting on the server (decision D4: reciprocal) |
| `report_subject` gains `message` (reports and cases) | Reporting one message |

## Backend (`app/modules/chat`)

- **`summary.py`** doesn't import the Duo service, so the snapshot can use it.
  - `encrypt_text` / `decrypt_text`.
  - `visible_to(viewer)`: not removed, and not reported by the viewer.
  - `receipts_on(a, b)`: both have receipts on.
  - `summaries(viewer, matches)`: per Duo, the last `seq`, the last visible
    message (one `DISTINCT ON` query), the unread count (messages from the
    other member after the viewer's read point) and the other member's read
    point (only with reciprocal receipts). Used by `GET /v1/matches` and the
    Duo snapshot.
- **`service.py`**:
  - `send` checks the text, then locks the Duo and checks it's open. A retry
    (same client id) returns the first message; the same id with other text
    gets 422. Otherwise it assigns `seq`, stores the ciphertext and emits
    `message.sent` with ids only.
  - `page` is newest-first with `limit+1` (for `hasOlder`) and then reversed;
    or it pages forward with `after`.
  - `react` upserts or deletes the reaction and emits `message.reaction`.
  - `mark_read` moves the read point forward, clamped to the last seq. It
    emits `message.read` only when receipts are reciprocal.
- **`router.py`** has request limits:
  - sending, 30 a minute;
  - reacting, 60 a minute;
  - reading, 240 a minute.
- **Settings.** `app/modules/users/settings.py` and `GET` / `PATCH /v1/me/settings`.
- **Realtime** (`realtime/publisher.py`):
  - `message.sent`: the handler reads and decrypts the message, then sends
    `message:new` to each member *relative to them*. Only the sender's copy
    carries the client id.
  - `message.reaction` and `message.read` follow the same pattern.
  - `message.removed` (from a moderator) becomes `message:removed`.
  - Events for a Duo that has ended since are dropped.
  - The `typing` command (`gateway.py`) needs the Duo joined and passes the
    Duo check. It's accepted at most every 3 s per Duo per connection, and
    published to the other member. Nothing is stored.
- **Moderation.**
  - Reports accept `message` subjects: a message from the other member of a
    Duo the reporter is in (their own gets 422).
  - `remove_content` accepts `message:<id>`: `removed_at` is set and
    `message.removed` is emitted.
  - The CLI's case view shows a reported message's text and audits the view
    (`moderation.content_viewed` with the operator). `case` now needs
    `--operator`.

## Frontend

- **Services**:
  - `ChatService` / `HttpChatService`: page, send (the app's client id is also
    the idempotency key), react, markRead;
  - `SettingsService` / `HttpSettingsService`;
  - `toMessage` and `toConversation` map the DTOs.
- **Types**:
  - `Message` gains `clientId` and `seq`; its status gains `sending`.
  - `Duo` gains `conversation` (the server's summary).
  - `PendingReply`, `pendingReply`, `partnerReplies` and the partner event
    `message_reaction` are removed.
- **State** (`state/social.ts`), pure helpers:
  - `withServerMessages`: replaces by id or by client id; sorts by seq, pending
    last; applies read marks; keeps the summary current;
  - `withPendingMessage` and `withMessageStatus`;
  - `withPartnerRead` and `withViewerRead`;
  - `withMessageReaction`, `withoutMessage` and `withUnreadFromThem`;
  - `withConversation`.
- **`AppProvider`**:
  - `openConversation` loads the newest page, or `after` the loaded seq once a
    chat has been loaded (and after a reconnect).
  - `readConversation` tells the server the newest seq from the other person
    that has been loaded. It's sent only when it moved.
  - `sendMessage` is optimistic ("sending"); `deliver` then uses the client id,
    and a failure shows "failed" (a 410 ends the Duo). `retryMessage` resends
    the same client id.
  - `reactToMessage` is optimistic and saved on the server; it reverts on
    failure.
  - `sendTyping` and `isPartnerTyping` (from `typing`, fading after 6 s or at
    their next message).
  - Live `message:new`, `message:reaction`, `message:read` and
    `message:removed` update the state.
  - Read receipts are read from and saved to the server; the switch reverts
    on failure.
- **Screens**:
  - `DuoChat` loads on open and marks read while visible. Typing is sent from
    the composer; the header's "typing…" is real. Receipts show "Sending…",
    "Sent" or "Read".
  - Matches' rows, the Duo home's conversation card and the unread counts use
    `lastMessageOf` and the server's `conversation`.
- **Persistence.** Messages are never saved on the device, and those saved by
  earlier builds (with simulated replies) are dropped when read.
- **Removed simulation**:
  - `DuoPartnerService.nextReply` and `messageReaction`;
  - the scripts' `replies`;
  - the scheduler's `deliverReply`;
  - `partnerReactsToMessage`.
- The Duo settings' disclosure now says only that "{name}'s answers in
  activities are simulated" (until Phase 14).
