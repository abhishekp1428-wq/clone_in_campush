# Phase 8: Media and photos

Profile photos now live in production media infrastructure: a private object store (Amazon S3; RustFS locally). The browser no longer stores any photos.

| What | Details |
|---|---|
| Upload | The API authorises one upload at a time and returns a **presigned POST**. Its policy pins the exact object key (built by the server), the Content-Type and the exact byte size, and it expires after 10 minutes. The browser sends the file straight to the store, and the API never proxies image bytes. |
| Completion | The API checks the store, not the browser: the object must exist with the declared size. Only then is it queued for processing. |
| Processing | A worker takes each job from a PostgreSQL queue (`SKIP LOCKED`). It checks the file signature, decodes the photo with only the JPEG, PNG or WebP decoders under a pixel budget, applies the EXIF orientation, converts to sRGB and **strips all metadata**. It then re-encodes a *large* (1280 px) and a *small* (320 px) JPEG and deletes the original. |
| Moderation | Amazon Rekognition `DetectModerationLabels` checks the re-encoded photo. The launch policy refuses explicit content, nudity short of swimwear, violence, disturbing imagery and hate symbols. |
| Outcomes | **ready**: usable. **rejected**: the photo can't be used, with a reason. **failed**: our side failed after four tries, and the student can retry without uploading again. |
| Profile photos | 2–6 per finished profile, in order; the first is the main photo. Upload, replace, remove, reorder and "make main" all go through one `PUT`, and photos left out are deleted. Onboarding can't finish with fewer than 2. |
| Viewing | Photos are served only through presigned GET URLs that last an hour, and only to signed-in, verified students. A URL is reused for half its life so browsers can cache the image. URLs name the photo, never its owner. |
| Deletion | A removed photo is deleted from the store at once. If that delete fails, the sweep retries it. Uploads that were never completed or never used are deleted after a day. |
| Frontend | `HttpMediaService` replaces `LocalPhotoStore`. The photo grid keeps its design and gains uploading, failed and Retry states. "Add a demo photo" is gone. |

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | The pipeline, the worker, the decisions made, and the frontend |
| [API.md](API.md) | Endpoints, DTOs, states and error codes |
| [SECURITY.md](SECURITY.md) | Threats and the controls against each |
| [TESTING.md](TESTING.md) | Tests, and the Phase 8 E2E milestone |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | MW-022 to MW-027: bucket, IAM, moderation policy, CSP, worker, CDN |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | What moved to the server, and what remains |
| [DONE.md](DONE.md) | Gate evidence |
