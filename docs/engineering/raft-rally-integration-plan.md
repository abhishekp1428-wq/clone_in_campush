# Campus Raft Rally integration plan

## Product modes

Campus Raft Rally must support three entry modes while sharing one deterministic game ruleset and renderer:

1. **Solo** — one authenticated student starts a private run and can play immediately. The initial solo release is a single-player challenge; no fake online opponents are shown.
2. **Duo** — a student opens the game from the Duo Games section and invites the paired student into a two-seat room. Both players see the same room state and submit actions.
3. **Squad (up to 4)** — a student creates a room and invites up to three other eligible students. Room capacity is four total participants, including the host.

## Entry points

- Campus Games: show Solo and Create Squad actions, plus Join by invite/code.
- Duo Games: show Raft Rally as a game tile; launch a Duo room with exactly two seats.
- Invite links/codes: resolve to a room only after authentication and eligibility checks. The host can share an invite; the room must reject a fifth participant and duplicate joins.

## Multiplayer architecture requirements

- Server-authoritative room state. Clients send validated player actions; they do not decide winners or overwrite the canonical state.
- Room membership and seat assignment are persisted with expiry/cleanup. Enforce capacity and membership on the server.
- Use the app's existing authenticated realtime transport where supported; retain a bounded polling/reconnect fallback.
- Include ready/start, reconnect/rejoin, leave, host departure, room expiry, and game-over states.
- Use idempotent action IDs or sequence numbers to prevent duplicate moves after retries.
- Do not expose private invite tokens in logs or analytics. Invite tokens must be unguessable, revocable/expiring, and scoped to one room.
- Validate every action server-side and rate-limit room creation, joins, and action submissions.
- Keep Solo state isolated from shared rooms. Do not imply that Solo is online multiplayer.

## UI and accessibility

- Reuse Campus Crush app shells, typography, motion and navigation rather than embedding the source project's standalone shell.
- Support narrow mobile viewports, touch targets, keyboard navigation, reduced motion, loading/error/empty states and reconnect feedback.
- Show the room roster (up to four), connection state, host, and invite/share affordance.
- Preserve existing Campus and Duo routes and game flows.

## Delivery phases

1. **Source audit and adapter** — inspect the complete Raft Rally source, its dependencies, asset requirements and game state transitions; map it into the Campus Crush frontend conventions.
2. **Solo vertical slice** — integrate the game screen and local state, add a Solo entry point, and verify build/typecheck plus core gameplay.
3. **Room backend** — add authenticated room create/join/leave/ready/start/action/state endpoints, capacity enforcement, expiry and tests.
4. **Duo + Squad UI** — wire Duo launch and invite-based four-seat rooms to the same backend and game renderer.
5. **Quality gates** — unit, API, component, E2E, reconnect, concurrency, authorization, abuse/rate-limit, mobile layout and production-build tests.
6. **Review** — publish a staging PR only after tests pass. Do not merge to production/main without explicit owner approval.

## Acceptance criteria

- Solo starts and completes without requiring another player.
- Duo allows exactly two eligible participants and blocks a third.
- Squad allows 1–4 participants, blocks participant five, and supports invite/rejoin.
- Two or more clients converge on the same server-authoritative state.
- Concurrent/duplicate actions cannot corrupt the game state.
- Unauthorized users cannot read or mutate a room.
- Disconnect/reconnect, host leave, room expiry and game-over are handled gracefully.
- Existing Campus Games, Duo Games and other routes continue to pass regression tests.
- No claim of real-time multiplayer is made until multi-client tests pass.
