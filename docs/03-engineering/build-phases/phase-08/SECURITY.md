# Phase 8 security review

## Threats and controls

| Threat | Control | Evidence |
|---|---|---|
| Writing to someone else's object, or anywhere in the bucket | Keys are built by the server from the owner's and the asset's ids. The POST policy pins the exact key, so a changed `key` field is refused by the store. The API has no endpoint that takes a key. | `test_the_store_holds_the_browser_to_the_authorisation` (wrong key → 400, bad signature → 403) |
| Touching another student's media by id | Every lookup filters on `owner_id`, and a mismatch reads as 404 (no existence oracle). `PUT /profile/me/photos` loads only the caller's assets. | `test_another_students_media_does_not_exist_for_you` (GET, complete, retry, DELETE → 404; PUT → `photo_not_found`) |
| Oversized uploads, storage abuse | Declared size ≤ 25 MB. The store enforces the exact size (`content-length-range`). Completion re-checks it with HEAD. The worker reads at most limit + 1 bytes. There are 12 unfinished uploads per student at most and a daily limit (60). Unused uploads are deleted after a day by the sweep, and after a day at the latest by the bucket lifecycle rule. | `test_the_size_limit`, `…_caught_on_completion`, `test_uploads_are_rate_limited`, `test_unfinished_uploads_are_capped`, `test_the_sweep` |
| A disguised file (HTML, script, polyglot) or a lie about the type | The signature is sniffed, and it must be JPEG, PNG or WebP *and* match the declared type. Only those three decoders are enabled. Nothing is served as uploaded: every photo is re-encoded, and the original is deleted. | `test_unusable_uploads_are_rejected` (html, php, gif, mismatch) |
| Decompression bombs and decoder memory | The pixel budget (60 MP) is checked from the header before decoding, backed by Pillow's own guard, which is turned into a hard error. JPEGs decode at a reduced scale. Processing runs in a worker thread, off the event loop. | `decompression-bomb` case (64 MP → `too_large`) |
| Leaking location or device data | EXIF (GPS, camera, serials, timestamps), comments and ICC profiles are dropped from every served file. The app also strips them on the device before upload. | `test_metadata_is_removed_and_orientation_applied` (it found and fixed a JPEG-comment carry-over during this phase) |
| Explicit or harmful photos | Rekognition moderation runs before a photo can be used. The launch policy is `BLOCKED_LABELS` (MW-024 for Trust & Safety review). Only label names and confidences are stored. The `local_dev` stand-in is refused outside local and test, both by config and by its constructor. | `tests/media/test_moderation.py`, `test_moderation_refuses_a_photo` |
| Unmoderated photos shown to others | Only `ready` photos can be put on a profile, and public responses list only `ready` photos. | `test_photo_rules` (`photo_not_ready`), `test_other_students_see_only_processed_profile_photos` |
| Public exposure of photos | The bucket is private (Block Public Access, MW-022). Photos are reached only through presigned GET URLs that last an hour, handed out only in authenticated responses: own profile, and the public profiles of students who can see each other (blocks apply). | `test_viewing_urls_are_signed_short_lived_and_reused` (unsigned → 403, altered → 403) |
| Identifying owners from URLs | Processed keys are `media/<asset>/…` with no user id. | `test_object_keys_never_reach_other_clients` |
| Deleted photos lingering | Removal marks the asset deleted, deletes the objects and records `purged_at`. If the store fails, the sweep retries. The URL cache holds only URLs, which stop working once the object is gone. | `test_photos_left_out_are_deleted`, `test_the_sweep_purges_what_a_failed_delete_left` |
| Races (two devices, sweep vs attach, stale workers) | Photo changes lock the student's row. The sweep uses `SKIP LOCKED` plus an `updated_at` check that a concurrent attach refreshes. A worker only records an outcome if it still owns the job and the asset is still processing; an asset deleted mid-job has its new variants removed. | `test_a_stalled_job_is_taken_over`, `test_a_photo_deleted_while_processing` |
| A poison image that crashes workers | After four attempts a job is failed (`worker_interrupted`) instead of looping forever. | `test_a_job_that_keeps_dying_stops_being_tried` |
| CSRF on uploads and changes | Same trusted-Origin check as every API route; the session cookie is SameSite=Lax and HttpOnly. The store upload carries no cookies (`credentials: "omit"`). | `test_uploading_needs_the_apps_origin` |
| Credentials in code or config | Deployed environments use the ECS task role for S3 and Rekognition. Config refuses access keys without a local endpoint, refuses a local endpoint in staging and production, and refuses a bucket named `…local…` there. | `tests/media/test_config.py` |

## Logging

Logged: asset and job ids, the outcome (`ready`, `rejected:<code>`, `retry:<code>`, `failed:<code>`), the duration, and storage operation names with their error types.

Never logged: image bytes, signed URLs or upload forms (they work as bearer tokens until they expire), moderation images, or access keys (`MEDIA_SECRET_ACCESS_KEY` is a `SecretStr` and doesn't appear in `repr` or the startup summary).

## Retention

| Data | Kept |
|---|---|
| Original upload | Until processing ends. A failed photo keeps it up to a day for Retry, after which the lifecycle rule deletes it. |
| Processed photos | While on the profile. Deleted immediately when removed; unused photos go after a day. |
| Asset rows | Kept as `deleted` with `purged_at` (no image data) for audit. Account deletion (a later phase) must delete the objects before cascading the rows. |
| Moderation record | Decision, label names, confidences and model version on the asset row. |
| Audit | `profile.photos_updated` with counts only. |

## Accepted and deferred

- **Signed URLs are bearer links for up to an hour.** Anyone given one can load that photo until it expires. This is the standard trade-off for private media; CloudFront signed URLs (MW-027) wouldn't change it.
- Face presence and "is it the same person as the live check" aren't checked. That is future Trust & Safety work, not required by the brief.
- The embedded worker shares CPU with the API. Photos are small (≤ 2048 px from the app) and processed one at a time. MW-026 moves the worker to its own service when needed.
