# Phase 8 mock-removal audit

Scan: `LocalPhotoStore|photoStore|local-photo|Add a demo photo|DEMO_PHOTO_POOL|PROFILE_PHOTO_CHOICES|generatedDemoPhoto|PREVIEW_PLACEHOLDER|profilePhotos|PROTOTYPE ONLY|picsum|pravatar` across `frontend/src` and `frontend/e2e`.

## Moved to the server, or removed

| Item | Classification before | Now |
|---|---|---|
| `services/photos/LocalPhotoStore.ts` (photos as data URLs in localStorage) and `PhotoStore.ts` | LOCAL PRODUCTION IMPLEMENTATION ("PROTOTYPE ONLY") | Deleted. `HttpMediaService`: S3 upload, server processing and moderation |
| `profilePhotos` in the per-student local state (`state/persistence.ts`) | LOCAL PRODUCTION IMPLEMENTATION | Deleted. `profilePhotos` comes from `OwnProfileResponse.photos`; old stored values are ignored |
| `campus_crush_photos_v1` localStorage key | LOCAL (stale data after the move) | Retired: deleted at start-up by `removeRetiredStorage` |
| `photoStore.prune()` in `main.tsx` | LOCAL | Deleted (the server's sweep does this now) |
| `photoStore.resolve()` in `useImageFallback` | LOCAL | Deleted (image sources are real URLs) |
| "No photos handy? Add a demo photo" (`DEMO_PHOTO_POOL`, `PROFILE_PHOTO_CHOICES`, `generatedDemoPhoto`) | **PRODUCTION RUNTIME MOCK** (a profile could go live with someone else's stock photo) | Deleted with its button |
| `PREVIEW_PLACEHOLDER_PHOTO` (a picsum photo in the student's own preview) | PRODUCTION RUNTIME MOCK (a stranger's photo, fetched from a third party) | Replaced by the local silhouette `FALLBACK_PHOTO` |
| `preparePhoto` returning a data URL sized for localStorage | LOCAL | Returns a JPEG `Blob` for upload |
| The app deciding a photo was acceptable | LOCAL | The server checks signature, decoding, size and moderation, and only then marks it `ready` |
| E2E onboarding clicking "Add a demo photo" | TEST relying on a mock | Uploads real JPEGs (drawn by the browser) through the photo grid |

## Remaining, with owner

| Item | Classification | Phase |
|---|---|---|
| `data/demoPhotos.ts` `facePhoto`/`lifestylePhoto` (pravatar and picsum) for the bundled sample profiles | Part of the PRODUCTION RUNTIME MOCK `LocalProfileRepository` | 9 (Discover shows real students with their real photos) |
| The same URLs on the landing page (`landing/*`) | LEGITIMATE STATIC CONTENT (marketing illustrations) | — |
| `FALLBACK_PHOTO` (inline SVG silhouette) | LEGITIMATE STATIC CONTENT (shown when an image fails to load) | — |
| `LocalProfileRepository`, simulated partners, local likes/matches/Duos | PRODUCTION RUNTIME MOCK | 9–10 (unchanged by this phase) |
| Plan chosen locally, no payment | PRODUCTION RUNTIME MOCK | 10 |

## Test-only

| Item | Classification |
|---|---|
| `LocalDevModerationProvider` (approves every photo) | LOCAL PRODUCTION IMPLEMENTATION for development only, refused by config and by its constructor outside `local`/`test` |
| `tests/media/*` stubs (`StubModeration`, `FlakyStorage`), `src/test/fixtures.ts` `photo()`, the Vitest `preparePhoto` stub (jsdom has no canvas) | TEST-ONLY |

No production path falls back to local photos. If the photos can't be loaded, onboarding shows its retry screen, and an upload that fails says why and offers Retry where that makes sense.
