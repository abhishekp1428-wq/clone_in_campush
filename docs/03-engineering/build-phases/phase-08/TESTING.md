# Phase 8 testing

Everything runs against the docker compose services (`docker compose up -d` in `backend/`). That includes the S3-compatible store (RustFS), with buckets `campus-crush-media-test` (pytest) and `campus-crush-media-e2e` (Playwright), each created with production's CORS and `uploads/` expiry rules. CI starts the same services (`.github/workflows/ci.yml`).

## Backend (`backend/tests/media/`)

| File | What it proves |
|---|---|
| `test_images.py` | The three formats become metadata-free JPEG variants. It covers scaling that keeps the shape, EXIF orientation applied and GPS, camera and comment removed, transparency flattened, colour profiles converted, the first frame of animations, 11 kinds of unusable upload (HTML, GIF, empty, type mismatch, truncated or broken JPEG/PNG/WebP, too small, a 64 MP decompression bomb), the minimum size, and file signatures |
| `test_uploads.py` | Needs a verified student and the app's Origin. Covers the full path (authorise → store → complete → process → signed URLs serve JPEGs with immutable caching → original deleted). Also: the size limit (25 MB exactly, 0), the allowed types, the store enforcing key, type, size and signature, an expired form refused by the store, completing before arrival, completing after the window, idempotent completion, a size mismatch caught on completion, another student's media reading as not found, the daily limit, and the unfinished-upload cap |
| `test_processing.py` | Rejections with reasons, and originals deleted. Moderation refusal (only labels stored, nothing kept) and approval records. Storage outage → backoff → failed → Retry → ready. Moderation outage → retried. Retry needs the original (`upload_again`). A stalled job taken over, where the first worker's late result doesn't count. A job that keeps dying stops being tried. A photo deleted mid-processing leaves no objects. The sweep (abandoned, unused and purge; attached and recent photos untouched), including purging what a failed delete left. The run loop picks up work and stops |
| `test_photos.py` | Empty to start. Order and main photo, reorder, replace, photos left out deleted (URL dead, `purged_at` set). Rules: duplicates, not ready, pending, unknown, more than 6, malformed. Onboarding needs 2. A finished profile keeps 2 (PUT and DELETE both refuse), and completeness follows photo count. Deleting unused uploads. Other students see only processed photos. URLs are signed, reused, private and tamper-proof. No object keys or owner ids reach clients |
| `test_moderation.py` | The Rekognition adapter against botocore's Stubber: bytes and threshold sent, blocked labels in both taxonomies refused, ordinary photos (swimwear, shirtless, alcohol, kissing, smoking) allowed, service errors meaning "try later". The local stand-in is refused outside local and test |
| `test_config.py` | Deployed environments: no local endpoint, no keys, no `…local…` bucket. Keys go together. Bucket name and endpoint format. Limits. The secret is never printed |
| `test_account_removal.py` | Deleting a user cascades their media rows |
| Updated | `tests/profiles/*` (completion now uploads two real photos through the helpers; the public DTO allow-list includes `photos`), `tests/foundation/*` (media settings in the environment tests) |

Helpers: `tests/media/helpers.py` runs the app's real flow (authorise, multipart POST to RustFS, complete, `MediaProcessor.drain()`). Tests set `MEDIA_WORKER=external` so processing is deterministic; `test_the_run_loop…` covers the embedded loop.

## Frontend

| File | What it proves |
|---|---|
| `services/media/HttpMediaService.test.ts` | The store gets the signed fields first and the file last, without cookies. Waiting for processing. Refused photos carry their reason. A failed photo carries its id and retries to ready. An `upload_again` retry. A failed store upload is cleaned up. Daily and size limits. Profile photos read and saved in order |
| `components/onboarding/PhotoGrid.test.tsx` | Main badge, reorder, remove. An upload shows "Adding photo" and joins the grid once processed. A refused photo shows the guidelines message. A failed one shows "Didn't finish" with Retry, which brings it in |
| `state/persistence.test.ts` | Photos and old profiles are no longer kept on the device, and the old photo key is deleted |

## End to end (Playwright, installed Edge)

**Milestone `e2e/photos.spec.ts`**: after sign-up and the live check, the student answers up to the photos question and then:

1. Picks a file that isn't an image and gets the refusal message; Continue stays disabled.
2. Uploads three real JPEGs. Each is processed and shown from the store (pixels decoded, signed URL).
3. Makes the third photo the main one.
4. Reloads: the same three photos return in the new order, from the server.
5. Shows that a photo URL without its signature is refused (403).
6. Removes one, finishes onboarding and picks a plan. The Profile page shows the chosen main photo.
7. In Edit profile, removing down to one photo disables Save with a hint. They upload a replacement, make it the main photo and save.
8. Reloads: the new main photo and the order persist.

Also updated: `onboarding.spec.ts` uploads real photos in place of "Add a demo photo". `createProfile` (used by `auth.spec.ts`) gives the profile two photos through the real upload flow, drawn by the browser's canvas, so no image files live in the repository.

Result: **16 passed** (auth 9, onboarding 3, photos 1, verification 3).
