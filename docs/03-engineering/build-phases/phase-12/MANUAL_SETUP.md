# Phase 12: Manual setup

Locally nothing is needed: the Vite dev server proxies the WebSocket
(`ws: true`), and Valkey comes with docker compose.

For deployed environments (rows in
`docs/03-engineering/build-phases/phase-11-20/MANUAL_WORK_REQUIRED.md`):

- **MW-038: CloudFront.** The `/v1` behaviour (or a `/v1/realtime` behaviour
  above it) must pass WebSocket upgrades:
  - caching disabled;
  - forward the `Sec-WebSocket-*` headers, `Origin` and the session cookie.
- **MW-039: ALB and ECS.**
  - ALB idle timeout: 120 s. The app pings every 25 s, and the default is 60 s.
  - Target group deregistration delay: 30 s.
  - Task `stopTimeout`: 30 s.
  - No stickiness is needed.
- **MW-040: Valkey.** Pub/sub and presence keys are ephemeral. Add alarms, and
  use an eviction policy that respects TTLs.

No new settings. The realtime limits are constants in
`app/modules/realtime/protocol.py`.
