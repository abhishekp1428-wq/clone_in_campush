# Phase 10 mock audit

## Moved to the server

| Was (frontend) | Now |
|---|---|
| `state/social.ts` `applyLike`: likes, quota spend and mutual detection on the device | `POST /v1/likes`, one server transaction |
| `SocialState.likedIds`, `SocialState.likeQuota`, `lib/parse.ts` `parseLikeQuota` | Deleted. `likes` and `quota_periods` on the server. Older stored state is read without them |
| `lib/likeQuota.ts` `quotaResetsAt`, refill on the device clock | `periodEnd` from the server. The app fetches the quota again when it passes |
| The plan in the device's state (`choosePlan`) | `effective_plan` from entitlements. The app's `plan` comes from the server's quota |
| Plan page "Switch to Crush+" (no payment) and onboarding's "Continue to Discover" on a paid plan | Removed. A paid choice says it "isn't available yet. Payments open soon", and everyone starts on Free |
| "Payment will be connected in the full version." | Removed |
| Matches made on the device when the liked profile "liked you" | Created on the server when both likes exist. `GET /v1/matches` is the list, and unmatch is `POST /v1/matches/{id}/unmatch` |
| Liking back from "Likes you" (Matches) on the device | The same server like |

## Still local (and why)

| What | Why | Tracked |
|---|---|---|
| The Duo's contents (messages, activities, rooms, the simulated partner) | Real Duos need realtime, chat and activities (roadmap 13–17). The app discloses the preview. A local Duo is created only for a real server match and ends when the server's match does | MW-032 |
| `config/plans.ts` display copy (names, prices, taglines, features) | The landing page shows plans to visitors who have no session. The numbers are checked against the server's table by `test_plan_catalogue.py`, so they can't drift | - |
| The app skipping the request at zero | Only saves a request: the server refuses at zero either way (the E2E proves it) | - |

## Test mocks kept

- `frontend/src/test/http.ts` (`stubApi`) and the new `HttpLikesService.test.ts` stub fetch.
- Backend `tests/likes/conftest.py` `likeable()` makes students straight in the database for the quota tests. The E2E makes them through the real API (`e2e/support/students.ts`).

## Search evidence

A search of `frontend/src` for `applyLike|likedIds|likeQuota:|quotaResetsAt|parseLikeQuota|choosePlan|Payment will be connected` finds two lines. `state/app-context.ts` has `likeQuota: LikeQuota | null`, the server's quota in context. `state/persistence.test.ts` has an old build's stored state, used to prove that none of it is kept.
