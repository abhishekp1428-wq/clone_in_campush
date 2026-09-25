# Phase 9 API

Every endpoint needs a signed-in, college-verified, human-verified student and a trusted `Origin`. The Discover endpoints, "likes received" and pass/undo also need the student's **own finished profile** (otherwise 403 `profile_required`): someone nobody can see doesn't browse others. People are always referred to by their profile's public `id`.

## Discover (Phase 0 D1–D4)

### `GET /v1/discovery/feed?limit=10&cursor=` → 200

```json
{
  "items": [
    {
      "profile": { "id": "…", "username": "bob", "name": "Bob Kapoor", "age": 21, "college": {…},
                   "program": "Computer Science", "year": "2nd year", "city": "Gwalior", "campusLocation": "",
                   "intention": "slow_burn", "customIntention": "", "interests": [...], "vibes": [...],
                   "campusRhythm": [...], "firstHangout": [...], "prompts": [...], "bio": "…",
                   "photos": [{ "id": "…", "url": "…", "thumbnailUrl": "…", "width": 960, "height": 1280 }],
                   "verified": true },
      "signals": [
        { "kind": "hangout", "values": ["Campus walk"] },
        { "kind": "intention", "values": ["slow_burn"] },
        { "kind": "interests", "values": ["Music", "Books"] }
      ]
    }
  ],
  "nextCursor": "opaque-or-null",
  "emptyReason": null
}
```

- `limit` is 1–20 (default 10). `cursor` is opaque; send back `nextCursor` for the next page.
- `signals` are ordered most useful first. Kinds: `hangout`, `interests`, `intention` (the value is the intent id), `rhythm`, `program`, `year`, `vibe`. They never include a weight or score.
- `emptyReason` appears only on an empty first page: `none`, `filtered` or `exhausted`.
- 400 `cursor_invalid`: the cursor was tampered with, belongs to someone else, or was made for other preferences. Start again without it.

### `GET /v1/discovery/count?genderPref=&years=&programs=&intentions=&interests=&vibes=&rhythms=` → 200 `{ "count": 3 }`

This counts how many people these (unsaved) preferences would show right now. List parameters repeat (`interests=Music&interests=Art`). Values outside the catalogue give 422 `filters_invalid`.

### `GET /v1/discovery/profiles/{profileId}` → 200

```json
{ "card": { "profile": {…}, "signals": [...] }, "actionable": true }
```

`actionable` is false once the student has passed on, liked or matched with them. The result is 404 `profile_not_found` for anyone the student can't see (another campus, blocked either way, reported, suspended, no profile).

### `POST /v1/discovery/passes` → 204

The body is `{ "profileId": "…" }`. Passing twice is harmless. It returns 404 `profile_not_found`, or 409 `already_liked`. It never costs a like.

### `DELETE /v1/discovery/passes/last` → 200 `DiscoveryCard`

This takes back the last decision if it was a pass, once. It returns 409 `nothing_to_undo` if there is none, or if a like, report or block came after. It returns 503 `undo_unavailable` if Redis is down.

### `GET` / `PUT /v1/me/discovery-preferences` → 200

```json
{ "genderPref": "everyone", "filters": { "years": [], "programs": [], "intentions": [], "interests": [], "vibes": [], "rhythms": [] } }
```

`genderPref` is `women` (identity woman), `men` (identity man) or `everyone`. Filters are any-of within a group and apply across groups together. Only catalogue values are allowed (422 `filters_invalid` with `fields["filters.<group>"]`). Duplicates are removed.

## People who like you (L2)

### `GET /v1/likes/received` → 200 `{ "items": [DiscoveryCard] }`

This lists pending likers, newest first, at most 50. People the student has answered (liked back, passed), matched with, blocked or reported are left out. "Show me" applies; filters don't. It stays empty until Phase 10 creates likes.

## Safety (B1–B3, R1)

| Endpoint | Result |
|---|---|
| `POST /v1/blocks` `{ profileId }` | 204. Idempotent. Hides both ways and ends an active match. 422 `cannot_block_self`. Works for anyone with a profile on the campus |
| `DELETE /v1/blocks/{profileId}` | 204. Idempotent. Only undoes the student's own block; the student's likes and passes of them are forgotten |
| `GET /v1/blocks` | 200 `{ items: [{ profileId, name, username, photoUrl }] }`, newest first |
| `POST /v1/reports` `{ subjectType: "profile", subjectId, reason, detail? }` | 204. `reason` is one of `fake_or_spam`, `inappropriate`, `harassment`, `not_a_student`, `other`; `detail` is at most 300 characters. One report per person (repeats change nothing). The reported person disappears from the reporter's Discover. 30 per day (429). 422 `cannot_report_self` |

## Changed

`PublicProfileResponse` (also `GET /v1/profiles/{username}`) gains `id`, the public id.

Generated types: `frontend/src/services/api/schema.gen.ts` (35 paths).
