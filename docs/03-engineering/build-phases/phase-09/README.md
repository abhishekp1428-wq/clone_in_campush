# Phase 9: Discover

Discover now comes from the server. It decides who a student can see, in what order, and what they share. The app only shows it.

| What | Details |
|---|---|
| Who can be seen | Other students on the same campus (their verified membership) with an active account that passed the live check, a finished profile and at least one processed photo. Anyone who blocked the student, or whom the student blocked or reported, is left out. |
| Who is in the deck | Everyone who can be seen, minus the people the student has already passed on, liked or matched with. "Show me" and the filters narrow it. Distance is never used. Intent narrows the deck only when the viewer opts into the "What they're looking for" filter; a student's intent never hides them by default (a product decision is open: MW-033). |
| Order | The hidden sum of shared-signal weights (the app's own rules, BR-37), then a per-viewer stable shuffle. No score, weight or rank ever leaves the server. |
| Shared context | The server returns `{kind, values}` signals (interests, hangout, intention, rhythm, program, year, vibe), most useful first. The app words them ("2 shared interests", "You both chose Campus walk"). They are computed from public answers only, never red flags. |
| Pages | 10 cards at a time with an **encrypted keyset cursor**, which is bound to the student and their preferences. Decisions made between pages drop out, so nobody is served twice. |
| Pass and undo | Passes are stored on the server. **Undo** takes back only the last decision and only once (BR-27): a later like, report or block ends it. |
| Preferences | "Show me" and the filters are stored on the server (D2) and applied by it. The filter sheet's "N people fit" comes from the server too. |
| People who like you | `GET /v1/likes/received`: pending likers, newest first. "Show me" applies; filters don't (BR-35). Likes themselves become server-side in Phase 10. |
| Blocks and reports | Blocks hide both people from each other everywhere and end a match (BR-30). Unblocking brings someone back as new (BR-31). A report is stored for moderation and hides that person from the reporter (BR-29). Before this phase the report form sent nothing. |
| Public ids | Other students are referred to by a random `profile.public_id`, never an account id (UUIDv7 ids would reveal when someone joined). |
| Removed | The bundled profiles in Discover, Matches, Settings and Duo (`LocalProfileRepository`), `likesUser` (fake mutual likes), the local deck logic (`buildQueue`, `matchesPreferences`, `peopleWhoLikeYou`), local passes, undo, blocks and preferences, and Discover's simulated loading. |

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Eligibility SQL, ranking, cursor, undo, frontend |
| [API.md](API.md) | D1–D4, L2, B1–B3, R1 and the count endpoint |
| [SECURITY.md](SECURITY.md) | Privacy boundaries and authorization |
| [TESTING.md](TESTING.md) | Tests and the E2E milestone |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | MW-028 (reports review) and MW-029 ("Show me" and identities) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | What moved, and what remains local until Phase 10 |
| [DONE.md](DONE.md) | Gate evidence |
