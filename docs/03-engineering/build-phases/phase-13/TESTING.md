# Phase 13: Testing

## Backend (pytest)

| File | What it proves |
|---|---|
| `tests/chat/test_chat.py` | Messages arrive in order, as each side sees them (`from`, and the client id only on one's own) |
| | A retry never duplicates (200 with the same message); the same id with other text is refused |
| | 16 sends at the same moment from both members get seqs 1–16, in order |
| | Text is checked: empty, over 500 characters, control characters, a bad client id |
| | Text is encrypted at rest |
| | Pages go back (`before`, `hasOlder`) and forward (`after`) |
| | Reading moves only forward and not past the last message; the matches list shows unread and the last message; receipts are reciprocal: one member switching them off hides them for both |
| | One reaction per person per message; replace; take back; unknown emoji refused; unknown message 404 |
| | Only members of an open Duo can chat; after a block both get 410 |
| | A reported message disappears for the reporter only; it opens a `message` case about the sender; one's own can't be reported |
| | A moderator's removal hides a message for both and emits `message.removed` |
| | Nothing of a message's text goes into the outbox |
| `tests/realtime/test_chat_events.py` | `message:new` reaches both, each as they see it (the sender's copy equals the API's answer) |
| | Reactions and reads arrive live; with receipts off, reading isn't told |
| | `typing` reaches the other member only, needs the Duo joined, and is throttled |
| | A removed message leaves both screens (`message:removed`) |

The migration test counts three more tables.

## Frontend (Vitest)

- `services/chat/HttpChatService.test.ts`:
  - pages mark what the other person has read;
  - a send uses the app's id, which is also the idempotency key;
  - react, take back and mark read;
  - 410 reaches the caller.
- `state/conversation.test.ts`:
  - server order with pending messages last;
  - a pending message is replaced by its server copy, never twice;
  - failed and sending;
  - read marks, which never go backwards;
  - unread until read;
  - reactions, one per person;
  - removal;
  - the newest message comes from what's loaded, else from the summary.
- `services/realtime/RealtimeClient.test.ts`: typing is sent at most every
  3 s per Duo.
- The likes and Duo service tests read the conversation summary.

## Browser (Playwright)

`e2e/chat.spec.ts` (Phase 13 milestone, campus `e2e-chat.ac.in`). Two browsers,
Alice and Bob:

1. Alice types, and Bob sees "typing…".
2. She sends; Bob sees the message live.
3. Bob's chat is open, so Alice sees "Read".
4. Bob answers; Alice sees it live.
5. The network drops as Alice sends: "Couldn't send. Tap to retry". Back
   online, she taps it, and the message reaches Bob exactly once.
6. A reload shows the whole conversation, in order, from the server.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (123 files) | clean |
| pytest | **617 passed** (601 before this phase) |
| Alembic check | clean |
| Smoke boot | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **110 passed** (98 before) |
| Playwright (Edge, real stack) | **22 passed** (21 before) |
