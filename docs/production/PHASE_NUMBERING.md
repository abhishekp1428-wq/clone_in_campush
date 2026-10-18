# A note on phase numbers

The brief that drove phases 11–20 and this repository's roadmap **do not use
the same numbers** from 16 onwards. Anyone comparing the two will otherwise
conclude that work is missing when it is not, or present when it is not.

| Brief's phase | This repository's phase | Where it lives |
|---|---|---|
| 11 Matching | 11 | [phase-11/](phase-11/) |
| 12 Matches | 12 | [phase-12/](phase-12/) |
| 13 Duo foundation + realtime | 12–13 (realtime landed with 12) | [phase-12/](phase-12/), [phase-13/](phase-13/) |
| 14 Duo chat | 13 | [phase-13/](phase-13/) |
| 15 Duo rooms / activities | 14–15 | [phase-14/](phase-14/), [phase-15/](phase-15/) |
| **16 Shared moments** | **16** | [phase-16/](phase-16/) |
| 17 Notifications | **18** | [phase-18/](phase-18/) |
| 18 Plans / payments / entitlements | **19** | [phase-19/](phase-19/) |
| 19 Safety / moderation / account controls | **11** (safety core) + **20** (console) | [phase-11/](phase-11/), [phase-20/](phase-20/) |
| 20 Admin / operations | **20** | [phase-20/](phase-20/) |
| *(not in the brief)* | **17 Campus confessions wall** | [phase-17/](phase-17/) |

Two consequences worth stating plainly:

1. **The repository has an extra phase.** Phase 17 is the campus confessions
   wall, which the 11–20 brief never mentions. It is a real product surface
   with its own API, moderation path and screen.
2. **Safety is split.** The brief puts block, report, unmatch and account
   lifecycle in its phase 19. Here the enforcement landed in phase 11 ("safety
   core") and the operator console in phase 20, so "is safety done?" has to be
   answered from both.

The brief's own numbers appear nowhere in the code or the migrations. The
migrations are named for the repository's phases:

| Migration | Phase |
|---|---|
| `f342c288268b` | 1–10 initial schema |
| `8d2f5a1c7e93` | 11 safety core and the Duo |
| `3f9c1d7e2b58` | 13 Duo chat |
| `a4e7c2d9f610` | 14 Duo activities |
| `5b8d1e0c3f27` | 15 Duo rooms |
| `f7c1d3e8a2b5` | 17–20 confessions, notifications, payments, admin |
| `b4d9f0a71c62` | corrects the drift that migration left (2026-10-17) |
| `c7a2e5b84f03` | admin TOTP replay protection (2026-10-17) |
| `e1b6c94d270a` | operator as an audit actor (2026-10-17) |

Phase 16 added **no** migration: `duo_moments` already existed from phase 14,
and the phase was the missing read path over it.
