# Phase 6 mock-removal audit

Scan: `livenessService|LivenessChallenge|LivenessStep|runChallenge|MockLiveness` across `frontend/src`, plus `local_dev` across both apps.

## Removed

| Item | Classification before | Replaced by |
|---|---|---|
| `services/liveness/MockLivenessService.ts` (fixed timeline, always passes, the stream is never analysed) | PRODUCTION RUNTIME MOCK (Phase 0 M-07) | `HttpLivenessService` → API → Rekognition |
| "Center your face / blink once / blink twice" script in `CameraStep` | Custom challenge (forbidden as a security control) | AWS `FaceLivenessDetector` |
| Liveness passing decided in the browser (`onPass`) | PRODUCTION RISK | The server's decision; `RequireHumanVerified` reads `humanVerified` from the session |
| Privacy text "no email is sent: the code is shown on screen" | STALE since Phase 4 (missed then) | Accurate text |
| Privacy text "doesn't … upload anything" and "none of it is sent to a Campus Crush server" | STALE | Accurate text (video to AWS; account on the server) |

## Kept

| Item | Classification | Limits |
|---|---|---|
| `LocalDevLivenessProvider` (API) + `LocalDevCheck` (web) | LOCAL DEVELOPMENT PROVIDER, explicit | Refused at startup outside `local` and `test`; labelled on screen; still runs through the real API decision path |
| `CameraDenied` help panel | LEGITIMATE UI | Reused for the provider's camera-access errors |

No production path can mark a student human-verified without a provider decision the server fetched itself.
