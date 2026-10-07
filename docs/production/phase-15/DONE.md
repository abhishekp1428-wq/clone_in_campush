# Phase 15: Done

Checked on 2026-10-06.

## The 17 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `app/modules/rooms` (catalogue, invitations, music, media, service, router), housekeeping, realtime events and `media:command` |
| 2 | Database | Done: migration `5b8d1e0c3f27`; `alembic check` is clean |
| 3 | API and event contract | Done: [API.md](API.md); Phase 12's EVENTS.md gains the room events and `media:command` |
| 4 | Frontend integration | Done: `roomsService`, room state merges, `useSharedPlayback`, the Music Room, Movie Room, Duo home invitations and Song Swap |
| 5 | Mock/local replaced | Done: rooms, invitations and playback positions are no longer kept on the device; the device scheduler is deleted; the catalogue players are renamed `Demo…` and decide nothing |
| 6 | Loading states | The rooms load with the Duo; until then they show their usual empty state (the queue fills in as it arrives) |
| 7 | Empty states | "The queue is empty right now"; no film yet leads to "What should we watch?" |
| 8 | Error states | Toasts for a song, reaction or invitation that didn't go through ("They've already invited you there", "That invitation has expired"); a refused play/pause puts back what the server says |
| 9 | Authentication and authorisation | Done: members of an open Duo only, over REST and socket; only the invited member answers |
| 10 | Server validation | Done: catalogue ids, rooms and activities, positions, actions per medium, the film being watched |
| 11 | Security | Done: [SECURITY.md](SECURITY.md) |
| 12 | Automated tests pass | Done ([TESTING.md](TESTING.md)) |
| 13 | Regression | Done: full pytest, Vitest and Playwright |
| 14 | Documentation | Done: this folder, EVENTS.md, DECISIONS.md (D5), `frontend/ARCHITECTURE.md`, AGENTS.md, README.md, the Privacy page |
| 15 | No TODO left | None in Phase 15's code |
| 16 | No silent fallback to fake data | None: a failed call says so; the rooms never invent a partner's song, reaction or answer |
| 17 | Nothing simulated speaks for a real student | Done: every song, reaction, invitation, play and pause from the other person is their own |

## Phase 15 gate

- Both students in a room see the same state: playback converges (tested from
  both sides, at the same moment, and for a late joiner), and the two-browser
  spec shows one student's pause pausing the other's.
- No room depends on a simulated partner.

**Status: COMPLETE.**

## Mock scan (production code, tests excluded)

| Occurrence | Class | Note |
|---|---|---|
| Rooms on the device (queue, film, positions, invitations), the device scheduler | **Removed** | This phase |
| `DemoMusicService`, `DemoMovieService` (renamed from `Mock…`) | Legitimate (D5) | They make sound and pictures on the device from the shared catalogue package; what plays and when is the server's |
| `useSimulatedLoad` (Duo home) | Production runtime mock, scheduled | Phase 16 |
| `LocalConfessionService`, `services/latency.ts`, `data/confessions.ts` | Production runtime mock, scheduled | Phase 17 (MW-034) |
| `LocalDevCheck` | Development-only | The liveness stand-in for the local-development provider |
| `localStorage` (`storage.ts`, `persistence.ts`, `parse.ts`, `parseDuo.ts`) | Legitimate | Settings, flags, room visits, subtitles and (until Phase 16) the moments list |
| `simulated` in `parseDuo.ts` / `persistence.ts` | Legitimate | Comments on clearing what earlier builds' simulated partner left |
