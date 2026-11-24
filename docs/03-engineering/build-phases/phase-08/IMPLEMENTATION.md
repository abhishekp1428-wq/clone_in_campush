# Phase 8 implementation

## The flow

```text
 app (PhotoGrid)                API                          object store             worker
 ───────────────                ───                          ────────────             ──────
 pick file → decode, scale to
 ≤2048 px, re-encode JPEG
 POST /v1/media/uploads ──────► checks type, size, quotas
   {contentType, bytes}         creates asset (pending_upload)
                         ◄───── presigned POST (key, type,
                                exact size, 10 min)
 POST file ─────────────────────────────────────────────────► policy enforced
 POST /v1/media/{id}/complete ► HEAD object: exists, size ok
                                asset → processing, job queued ─────────────────────► claim job (SKIP LOCKED)
                                                                                      read original (≤ limit)
 GET /v1/media/{id} (polls) ──► status                                                check + re-encode
                                                                                      Rekognition moderation
                                                                                      write large/small
                                                           ◄──────────────────────────  delete original
 PUT /v1/profile/me/photos ───► ownership, ready, order                               asset → ready
   {assetIds}                   (removed ones deleted + purged)
 <img src=signed GET URL> ─────────────────────────────────► 1 h URL, private bucket
```

## Backend

| File | Role |
|---|---|
| `app/infra/storage.py` | `ObjectStorage`: presigned POST (key, Content-Type and `content-length-range` conditions), presigned GET, HEAD, bounded read, write with `Cache-Control`, batch delete, and the local bucket's setup (CORS and lifecycle). boto3 runs in worker threads. Errors become `ObjectStorageError` with the operation name only. |
| `app/modules/media/images.py` | Signature sniffing, decoding restricted to the three formats, pixel budget (60 MP, checked from the header), minimum side 240 px, EXIF orientation, sRGB conversion, alpha flattened onto white, first frame only, and a metadata-free JPEG re-encode (quality 82, progressive). |
| `app/modules/media/moderation.py` | The `RekognitionModerationProvider` (`DetectModerationLabels`, `MEDIA_MODERATION_MIN_CONFIDENCE`), the `BLOCKED_LABELS` launch policy for both taxonomy versions, and the `LocalDevModerationProvider`, which is refused outside local and test. |
| `app/modules/media/service.py` | Upload authorisation (size, 12 unfinished uploads at most, daily limit), idempotent completion, retry, ownership lookups (another student's asset reads as 404), profile photo ordering, deletion and purge. `MediaUrls` signs viewing URLs and reuses each for half its TTL via Redis; if Redis is down it just signs again. |
| `app/modules/media/worker.py` | `MediaProcessor`: claims a job, processes it, and settles the outcome only if the job is still its own and the asset is still processing. It also does backoff (10 s, 60 s, 300 s) and gives up after four attempts, takes over stale jobs after 10 minutes, fails a job that keeps crashing its worker, and runs the sweep. |
| `app/modules/media/router.py` | `/v1/media/*` and `/v1/profile/me/photos`. Every endpoint requires `CurrentStudentDep` (session, verified college, passed live check) and a trusted Origin. |
| `app/worker.py` | `python -m app.worker`: the worker as its own process (for `MEDIA_WORKER=external`); it stops cleanly on SIGTERM. |
| `app/cli.py` | `python -m app.cli media setup-local-bucket`: creates the local bucket with the CORS and lifecycle rules production gets from infrastructure. It is refused anywhere but local and test. |
| `app/main.py` | Wires the store, URL signing, moderation and the processor. With `MEDIA_WORKER=embedded` the processor runs as a background task, and shutdown lets the current photo finish (20 s). |
| `profiles/service.py` | Completing onboarding requires ≥ 2 ready photos (`fields.photos`). Photos count toward completeness (3rd and 4th photo, +5 each). `refresh_completeness` runs after photo changes. |
| `profiles/router.py`, `schemas.py` | `OwnProfileResponse.photos` and `PublicProfileResponse.photos`. The public response lists ready photos only. |
| Migration `3c7a9e2b5d14` | `media_assets.purged_at`, plus the index `(status, updated_at)` used by the sweep. |

### Decisions

| Decision | Why |
|---|---|
| **Presigned POST**, not PUT | Only a POST policy can enforce the size range at the store. The API also re-checks the size on completion, in case a store ignores the condition. |
| **Server-built keys** `uploads/<owner>/<asset>/original`, then `media/<asset>/<variant>.jpg` | Clients never choose a key. Processed paths leave out the owner's id because other students see them (user ids are UUIDv7 and would reveal when an account was created). |
| **Re-encode everything** | Nothing is served as uploaded: no polyglot files, no metadata (GPS), one known-safe format. The app also scales and re-encodes before upload, which saves bandwidth and strips metadata on the phone. |
| **PostgreSQL job queue** (no SQS yet) | The Phase 2 schema already has it. It is transactional with the asset row and needs no new infrastructure. `SKIP LOCKED` lets it scale to several workers. |
| **Embedded worker by default** | One service to run at launch. The same code runs as its own service when volume grows (MW-026). |
| **Presigned S3 GET, not CloudFront (yet)** | Private by default and nothing extra to operate. URL reuse keeps browser caching working. CloudFront signed URLs are an optional later step (MW-027) for global latency and cost at scale. |
| **Only ready photos can go on the profile** | The public profile never shows an unmoderated photo, and the profile's list never contains a broken photo. The grid shows photos in progress on the device until they're ready. |
| **One `PUT` for the whole list** | Order, main photo, replace and remove are all the same operation. It runs as one transaction under a per-student row lock, so two devices can't interleave. |
| **Rejected ≠ failed** | *Rejected* means choose another photo. *Failed* means our side broke, and Retry reuses the kept original (it stays for up to a day). |

## Frontend

| File | Change |
|---|---|
| `services/media/{MediaService,HttpMediaService}.ts` | Authorise → POST to the store (no cookies, the file last) → complete (retried; completing twice is harmless) → poll until ready, rejected or failed (up to 90 s). Also retry, discard, and get/set the profile's photos. Failures become `PhotoUploadError` with a reason (`rejected`, `failed`, `upload`, `limit` or `timeout`) and the server's code. |
| `lib/image.ts` | `preparePhoto` returns a JPEG `Blob` (≤ 2048 px) for upload, instead of a data URL sized for localStorage. |
| `components/onboarding/PhotoGrid.tsx` | Same design. It works with `ProfilePhoto` objects; while photos are in progress it shows the shimmer tile, and a failed one shows a "Didn't finish" tile with **Retry** and remove. It gives specific messages for refused photos and reports `onBusyChange` so screens can wait. Leaving the screen cancels uploads. "Add a demo photo" is removed. |
| `pages/Onboarding.tsx` | Loads the profile's photos with the progress. Each change is saved to the server in order. Finishing saves the list once more, then completes. A refused list reopens the photos question. Continue waits while a photo is uploading. |
| `pages/EditProfile.tsx` | Photos are part of the form: new uploads start immediately, and the list is saved on **Save** (photos first, then the answers). Save is disabled while photos are uploading or fewer than 2 remain, with a hint. |
| `state/AppProvider.tsx` | `profilePhotos` comes from the server profile. `saveProfilePhotos` PUTs the list and re-reads the profile (for completeness and the main photo). The profile is re-read every 20 minutes and when the app returns to the foreground after that, well before the photo URLs expire. |
| `state/persistence.ts`, `services/storage.ts` | Photos are no longer in the per-student state. The old `campus_crush_photos_v1` key is deleted at start-up. |
| `services/photos/*`, `main.tsx` prune | Removed. |
| `data/demoPhotos.ts` | `DEMO_PHOTO_POOL`, `PROFILE_PHOTO_CHOICES`, `generatedDemoPhoto` and the preview's remote placeholder are removed. The preview uses the local silhouette. |
| `pages/Privacy.tsx` | States where photos are stored, what processing does, who can see them, and how deletion works. |
