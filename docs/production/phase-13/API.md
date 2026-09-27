# Phase 13: API

Every chat endpoint needs a verified student who is one of the Duo's two
members, while the Duo is open and the two can interact:

| Status | Code | When |
|---|---|---|
| 404 | `duo_not_found` | Not their Duo, or the other member is unavailable |
| 410 | `duo_ended` | The Duo has ended |

Messages are always relative to the reader: `from` is `me` or `them`. There
is never an account id.

## MS1: `GET /v1/duos/{duoId}/messages?before=&after=&limit=`

- Without `after`: the newest `limit` (default 50, at most 100), or those before
  `before`. `hasOlder` says there are earlier ones.
- With `after`: the ones after that seq (catching up after a reconnect).
- Messages the reader reported, or that a moderator removed, are left out.

```json
{
  "items": [
    {
      "id": "…",
      "seq": 1,
      "from": "me",
      "text": "Chai at 5?",
      "createdAt": "…",
      "reactions": [{ "emoji": "✨", "from": "them" }],
      "clientMessageId": "…"
    }
  ],
  "hasOlder": false,
  "partnerReadUpTo": 1
}
```

- `clientMessageId` is present on the reader's own messages only.
- `partnerReadUpTo` is `null` unless both members have read receipts on.

## MS2: `POST /v1/duos/{duoId}/messages`

- The body is `{"clientMessageId": "…", "text": "…"}`.
  - `clientMessageId`: 8–64 characters from `A-Z a-z 0-9 _ -`, chosen by the app.
  - `text`: 1–500 characters after trimming; no control characters other
    than line breaks.
- It answers **201** with the message, or **200** with the *same* message when
  that client id was already used with the same text (a retry). The same id
  with different text gets 422 `client_message_id_reused`.
- Other errors (422): `message_empty`, `message_too_long`, `message_invalid`.
- Limit: 30 a minute per student.

## MS3: `PUT /v1/duos/{duoId}/messages/{messageId}/reaction`

The body is `{"emoji": "❤️" | "😂" | "✨" | "👍" | null}`. It returns the
message. 404 `message_not_found` for a message the reader can't see. Limit: 60
a minute.

## MS4: `POST /v1/duos/{duoId}/messages/read`

The body is `{"upToSeq": n}`. It returns `{"upToSeq": …}`, the reader's read
point, which only moves forward and never past the last message. Limit: 240 a
minute.

## U2 (part): `GET` / `PATCH /v1/me/settings`

The body is `{"readReceipts": bool}`. Receipts are reciprocal: if either
member has them off, neither is told how far the other has read.

## Changed

- `GET /v1/matches` items and `GET /v1/duos/{id}` gain `conversation`:
  `{lastSeq, last: {from, text, createdAt} | null, unread, partnerReadUpTo}`.
- `POST /v1/reports` accepts `"subjectType": "message"`. The message must come
  from the other member of one of the reporter's Duos. It disappears for the
  reporter.

## Realtime (see also Phase 12's EVENTS.md)

| Direction | Event | Fields |
|---|---|---|
| app → server | `typing` | `duoId`. Needs the Duo joined; accepted every 3 s at most |
| server → the other member | `typing` | `duoId` |
| server → both | `message:new` | `duoId`, `message` (the MS1 shape, relative to each member) |
| server → both | `message:reaction` | `duoId`, `messageId`, `emoji` (or null), `from` |
| server → the sender's side | `message:read` | `duoId`, `upToSeq` (only with reciprocal receipts) |
| server → both | `message:removed` | `duoId`, `messageId` (a moderator removed it) |

## Operator CLI (changed)

- `moderation case --id … --operator "name"`: a reported message is shown,
  and the view is audited.
- `moderation act … --content message:<id>`: removes it for both.
