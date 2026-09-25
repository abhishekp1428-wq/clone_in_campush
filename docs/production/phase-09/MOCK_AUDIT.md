# Phase 9 mock-removal audit

Scan: `profileRepository|LocalProfileRepository|PROFILES|likesUser|buildQueue|matchesPreferences|peopleWhoLikeYou|passedIds|blockedIds|lastPass|hideProfile|useSimulatedLoad|nothing is sent|stay on your device` across `frontend/src`.

## Moved to the server, or removed

| Item | Classification before | Now |
|---|---|---|
| `LocalProfileRepository` + bundled `PROFILES` as Discover's candidates (also Matches, Settings, Duo lookups) | **PRODUCTION RUNTIME MOCK** | `GET /v1/discovery/feed` (real students). Lookups by id use the session's `profileCache`, filled from server responses. Both files were deleted (`services/profiles/{ProfileRepository,LocalProfileRepository}.ts`) |
| `likesUser` (profiles that "already like you", so a like was a fake match) | **PRODUCTION RUNTIME MOCK** (fake mutual interest) | Removed from the type and the data. A like on the device is never a match. Mutual likes are the server's in Phase 10 |
| `buildQueue`, `matchesPreferences` and the relevance score in the browser | LOCAL (authoritative ordering in the client) | Server ranking. Only the card layout choice remains in the app |
| `peopleWhoLikeYou` (filtering `likesUser`) | PRODUCTION RUNTIME MOCK | `GET /v1/likes/received` |
| Local passes, `lastPass` and undo | LOCAL | `POST /v1/discovery/passes`, `DELETE /v1/discovery/passes/last` |
| Local blocks and `blockedIds` (one-sided, device only) | LOCAL, **SAFETY RISK** | `POST/DELETE/GET /v1/blocks`, enforced both ways |
| Report flow "Demo only; nothing is sent", "reports stay on your device" | **PRODUCTION RUNTIME MOCK** | `POST /v1/reports`; the copy is corrected |
| `hideProfile` after a report (local) | LOCAL | The server hides the reported person from the reporter |
| Discovery preferences in local state | LOCAL | `GET/PUT /v1/me/discovery-preferences`, applied by the server |
| The filter sheet's local count | LOCAL | `GET /v1/discovery/count` |
| `useSimulatedLoad` on Discover and Matches | PRODUCTION RUNTIME MOCK (fake loading) | Real loading, error and empty states |
| `DiscoveryProfile.gender` (a stand-in for identity) | STALE | Removed; identity stays private and "Show me" is applied by the server |
| The Welcome fan ("Real people from the campus, not an illustration") | Fake social proof | Kept as a decorative illustration (hidden from screen readers) with honest wording |

## Remaining, with owner

| Item | Classification | Phase |
|---|---|---|
| Likes and the weekly quota (`likedIds`, `likeQuota`, `applyLike`) | PRODUCTION RUNTIME MOCK (local, spoofable) | **10** (the deck skips people liked on the device until then) |
| Plan chosen locally, no payment | PRODUCTION RUNTIME MOCK | 10 (entitlements) and later (payments) |
| Duos, the simulated partner (`MockDuoPartnerService`, `partnerScripts`) and Duo loading (`useSimulatedLoad` in DuoHome) | PRODUCTION RUNTIME MOCK | Later phases (matches, realtime, Duo). No new Duo can start now: nothing on the device creates matches |
| Shared context inside a Duo (`deriveSharedSignals` on the device) | LOCAL display (both profiles come from the server) | With the Duo phases |
| `data/profiles.ts` sample students | LEGITIMATE STATIC CONTENT (landing illustrations and the Welcome fan) | — |

No production path falls back to bundled profiles. If the feed fails, Discover shows its error state with a retry.
