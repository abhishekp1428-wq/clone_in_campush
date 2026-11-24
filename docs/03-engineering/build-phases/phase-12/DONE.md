# Phase 12: Done

Checked on 2026-09-28.

## The 17 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `app/modules/realtime` (gateway, hub, presence, publisher), logout's `session.revoked` |
| 2 | Database | Nothing new: presence is ephemeral (Valkey); events come from Phase 11's outbox |
| 3 | API and event contract | Done: [API.md](API.md), [EVENTS.md](EVENTS.md) |
| 4 | Frontend integration | Done: `RealtimeClient`, `SocketDuoSync`, presence and events in `AppProvider`, the Duo's live room in `DuoLayout` |
| 5 | Mock/local replaced | Done: `LocalDuoSync` deleted; simulated presence (`partnerRoom`, `join_room`, `media_follow`, `joinDelayMs`, `partnerPresence`) removed |
| 6 | Loading states | The Duo shows offline until the server answers (milliseconds after joining) |
| 7 | Empty states | "… is offline" when the other person isn't around |
| 8 | Error states, including a dropped connection | "Reconnecting…" while the socket is down; backoff and jitter; a re-read after reconnect; 4401 checks the session and signs out |
| 9 | Authentication and authorisation on every message | Done: handshake (Origin, cookie, verified student); every Duo command re-checked; 60 s re-check; immediate eviction |
| 10 | Server validation | Done: a discriminated union of commands; limits on size, rate, type and silence |
| 11 | Security | Done: [SECURITY.md](SECURITY.md) |
| 12 | Automated tests pass | Done: pytest 601, Vitest 98, Playwright 21 ([TESTING.md](TESTING.md)) |
| 13 | Regression | Done: full pytest, Vitest and Playwright runs |
| 14 | Documentation | Done: this folder, `frontend/ARCHITECTURE.md`, and MW-038 to MW-040 |
| 15 | No TODO left | None in Phase 12's code |
| 16 | No silent fallback to fake data | None: if the socket is down, the app says "Reconnecting…"; presence is never invented |
| 17 | Nothing simulated appears present on behalf of a real student | Done: presence, and "in the … Room", are the server's. The simulated replies and answers remain until Phases 13–14, and say so |

## Phase 12 gate

- Two real browsers see each other's presence live (`e2e/realtime.spec.ts`).
- No simulated presence remains in production code.

**Status: COMPLETE.**
