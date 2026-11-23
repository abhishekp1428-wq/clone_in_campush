# Phase 9 implementation

## Backend: `app/modules/discovery`

| File | Role |
|---|---|
| `shared_context.py` | The app's shared-context rules, ported exactly: overlaps in the other student's order, weights (hangout 6+, interests 3.5/5/6.5, intention 5.5, or 2.5 for open-ended intents, rhythm 4+, program 3 unless "Other", year 2.5, vibe 2+), and order by weight, then kind. An intent in someone's own words is never "the same". `relevance()` is internal. |
| `service.py` | Eligibility, ranking, pages, count, one profile, pass and undo, people who like you, blocks and reports (all below). |
| `schemas.py` | `DiscoveryCard {profile: PublicProfileResponse, signals: [{kind, values}]}`, `DiscoveryFeed`, `DiscoveryPreferences`, `ProfileView`, `LikesReceived`, `BlockedList`, `ReportCreate`. |
| `router.py` | `/v1/discovery/*`, `/v1/me/discovery-preferences`, `/v1/likes/received`, `/v1/blocks`, `/v1/reports`. |
| `profiles/views.py` | The profile response builders, moved out of the profiles router so Discover builds the same `PublicProfileResponse`. It now includes `id` (the public id). |
| `profiles/service.py` `load_bundles` | Profiles, selections, prompts and photos for a whole page in four queries. |
| Migration `6e1b4d9a2f70` | `profiles.public_id` (random, unique, filled for existing rows), and an index on `reports (reporter_id, subject_user_id)`. |

### Eligibility (one SQL query)

```text
profiles JOIN users JOIN college_memberships
WHERE profile.user_id <> viewer
  AND onboarding completed, user.status = active, human_verified_at IS NOT NULL
  AND membership.college_id = viewer's college
  AND EXISTS a ready profile photo
  AND NOT EXISTS a block either way
  AND NOT EXISTS a report by the viewer about them
 [deck] AND NOT EXISTS the viewer's pass / like, and no match between them
 [prefs] AND identity = woman|man ("Show me"), AND each non-empty filter group (any of)
```

"Show me: women" means identity `woman`, and "men" means `man`. Students who are non-binary, self-describe or keep it private appear under "Everyone". This is the app's existing one-way model, recorded as a product decision in MW-029. Filters accept only catalogue values (own answers aren't filterable) and are validated on save and on count.

### Ranking and pages

Every request ranks the eligible set, capped at 5,000 per campus:

- The key is `(-2 × score, sha256(viewer:public_id)[:8], public_id)`. Scores are multiples of 0.5, so doubling makes them exact integers.
- The cursor is `base64url(AES-GCM(json({k: key, f: preferencesFingerprint})))`. It is encrypted with the field-encryption keyring, and its purpose and owner (the viewer id) are bound as associated data.
- Invalid, foreign or stale cursors (made for other preferences) give 400 `cursor_invalid`, and the app starts again.
- The next page is the items whose key is greater than the cursor's, still eligible at request time. A decision between pages simply removes someone, and a key never repeats.
- An empty first page says why: `none` (nobody else can be seen), `filtered` (the filters exclude everyone left), or `exhausted`.

Scale: ranking per request is O(campus). It is fine for one college in the low thousands of students. Precomputed rankings are a later optimisation, not needed at launch.

### Pass and undo

A pass is `INSERT … ON CONFLICT DO NOTHING` and is idempotent. It is refused (409 `already_liked`) for someone already liked. Undo follows the app's rule: only the last decision, and only once.

- **Storage:** the passed person is kept in Redis (`discovery:undo:<viewer>`, one day). `DELETE /passes/last` reads and clears it atomically (`GETDEL`).
- **Cancellation:** a report or block of that person clears it, and so will any like in Phase 10.
- **Degradation:** if Redis is down, passes still work and undo reports 503.

### Blocks and reports

A block ends an active match between the two. It audits `safety.blocked`.

An unblock deletes the blocker's likes and passes toward that person (BR-31) and audits `safety.unblocked`.

A report stores the reason and the detail (for moderators) and is unique per reporter and person. It audits `safety.reported` with the reason only. Reports are limited to 30 per day per student.

## Frontend

| File | Change |
|---|---|
| `services/discovery/{DiscoveryService,HttpDiscoveryService,profileCache}.ts` | All of the above over HTTP. Cards map the public profile onto `DiscoveryProfile` and word the signals with `describeSignal`; unknown kinds are skipped. Every profile seen goes into the session's in-memory `profileCache` (nothing is stored on the device). |
| `hooks/useDiscoverDeck.ts` | Keeps a small buffer of cards. It fetches the next page when three are left, starts over for new preferences or a stale cursor, and asks for the empty reason when done. It skips people liked on this device, whom the server can't know about until Phase 10, without looping. |
| `hooks/useViewedCard.ts` | `?view=<id>` from the deck or the "Likes you" list, or else from the server (a reload or a link still works). |
| `hooks/useLikesReceived.ts` | People who like you, with loading, error and retry states. |
| `pages/Discover.tsx` | Same design: the deck, pass (sent to the server, and put back with a toast if it fails), undo (server), view, report and block (server), the empty state from the server's reason, and an error state with retry. The simulated loading is gone. |
| `components/discovery/FilterSheet.tsx`, `pages/Preferences.tsx` | Counts come from the server (debounced and cancellable), and saving waits for the server. |
| `pages/Matches.tsx` | "People who like you" from the server, with an error and retry state. Duo sections read partner profiles from `profileCache`. |
| `pages/Settings.tsx` | The blocked list comes from the server (with loading, error and empty states), and so does unblocking. |
| `components/safety/*`, `components/duo/DuoSettingsSheet.tsx` | The report flow **sends** the report (with sending and error states). "In this demo, reports stay on your device" is gone. |
| `lib/sharedContext.ts` | `describeSignal(kind, values)` words a server signal. Weights are internal to the on-device derivation that Duo still uses. `whyFromSignals` builds the card's reasons. |
| `lib/discovery.ts` | Only the card layout remains (`cardVariantFor`). |
| `state/*` | `preferences`, `passedIds`, `blockedIds` and `lastPass` left the local state. Preferences load from the server once the profile exists. Blocking and unblocking go to the server first. Likes and quota stay local until Phase 10. |
| `types/profile.ts` | `DiscoveryProfile` loses `gender` (identity is private) and `likesUser` (fake), and gains `customIntention`. |
| `data/profiles.ts`, `pages/Welcome.tsx` | The sample students are now only landing-page illustrations (and the signed-out Welcome fan, which is decorative and hidden from screen readers). |
| E2E server (`scripts/serve_e2e.py`) | Each run starts with no accounts. A second E2E-only campus (`e2e-discover.ac.in`) keeps the Discover spec's students apart from the other specs'. |
