# Phase 14: Done

Checked on 2026-09-28.

## The 17 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `app/modules/activities` (content, rules, service, summary, router), realtime handler, summaries on Matches and the Duo |
| 2 | Database | Done: migration `a4e7c2d9f610`; `alembic check` is clean |
| 3 | API and event contract | Done: [API.md](API.md); Phase 12's EVENTS.md gains the `activity:*` events |
| 4 | Frontend integration | Done: `activityService`, server runs in state, `useRun`, all ten activity screens and the Movie Room's pick |
| 5 | Mock/local replaced | Done: `MockDuoPartnerService`, `DuoPartnerService`, the partner scripts, the partner scheduler, the partner's hidden answers (M-25) and the simulated screening reactions are deleted; runs are no longer saved on the device |
| 6 | Loading states | "One moment…" (or "Getting {name}'s three things…") until the server has the run; buttons wait while a call is on its way |
| 7 | Empty states | "No questions left right now"; Two Truths with nothing open asks you to write yours |
| 8 | Error states | The server's problem in plain words above the button, and "Try again" when a run can't load; a failed answer resent never counts twice; 410 ends the Duo |
| 9 | Authentication and authorisation | Done: members of an open Duo only; each side of Two Truths is its own member's |
| 10 | Server validation | Done: every answer against the content package and the run |
| 11 | Security | Done: [SECURITY.md](SECURITY.md), with the sealing contract test |
| 12 | Automated tests pass | Done: pytest, Vitest and Playwright ([TESTING.md](TESTING.md)) |
| 13 | Regression | Done: full pytest, Vitest and Playwright runs |
| 14 | Documentation | Done: this folder, EVENTS.md, `frontend/ARCHITECTURE.md`, AGENTS.md, README.md, the Privacy page, the Phase 1–10 register (MW-032) |
| 15 | No TODO left | None in Phase 14's code |
| 16 | No silent fallback to fake data | None: when the server doesn't answer, the screen says so and offers to try again |
| 17 | Nothing simulated speaks for a real student | Done: messages (Phase 13), activity answers and presence are the other student's own. Rooms and invitations stay on the device until Phase 15, never act for them, and the Duo's settings say so |

## Phase 14 gate

- No answer is visible before both students lock theirs in: the contract test
  (`tests/activities/test_sealed.py`), the realtime field test, and the
  two-browser spec (her words are nowhere in his page until the reveal).
- Nothing in production simulates the partner: the simulated partner's code is
  deleted, and a search finds no production path left.

**Status: COMPLETE.**

## Mock scan (production code, tests excluded)

Searched `frontend/src` for Mock, Local*, localStorage, sessionStorage, fake,
dummy, simulat*, hardcoded, setTimeout, Math.random, fixture and seed.

| Occurrence | Class | Note |
|---|---|---|
| Activities (`MockDuoPartnerService`, partner scripts, scheduler answers) | **Removed** | This phase |
| `MockMusicService`, `MockMovieService` (`services/index.ts`) | Production runtime mock, scheduled | Phase 15: only the demo catalogue's metadata and local rendering may stay, from the same data the server serves |
| `useSimulatedLoad` (Duo home) | Production runtime mock, scheduled | Phase 16 |
| `LocalConfessionService`, `services/latency.ts`, `data/confessions.ts` | Production runtime mock, scheduled | Phase 17 (MW-034) |
| `LocalDevCheck` | Development-only | The liveness stand-in, used only when the API says it runs the local-development provider |
| `localStorage` (`services/storage.ts`, `state/persistence.ts`, `lib/parse.ts`) | Legitimate (per-device settings and the rooms until Phase 15–16) | Duo data leaves the device in Phase 16 |
| `setTimeout`, `Math.random` (floating reactions, reconnect jitter) | Legitimate | UI timing and visuals only |
| `seed` (`lib/username.ts`, `SynthPlayer`, landing photos, `data/profiles.ts`) | Legitimate static content | Deterministic suggestions, synth parameters, labelled landing illustrations |
| "fake" (`SafetyFlows`, `Safety`, `fake_or_spam`) | Legitimate | Report wording |
