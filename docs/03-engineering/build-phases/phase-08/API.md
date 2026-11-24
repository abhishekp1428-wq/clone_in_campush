# Phase 8 API

Every endpoint needs a signed-in, college-verified, human-verified student (`CurrentStudentDep`) and, like every endpoint, a trusted `Origin`. An asset id that isn't the caller's gets **404 `media_not_found`**, whoever it belongs to. Errors use the problem+json contract.

## Uploading

### `POST /v1/media/uploads` → 201

```json
{ "contentType": "image/jpeg", "bytes": 482113 }
```

`contentType` must be `image/jpeg`, `image/png` or `image/webp`, and `bytes` must be between 1 and `MEDIA_MAX_UPLOAD_BYTES` (25 MB).

```json
{
  "asset": { "id": "…", "status": "pending_upload", "failureCode": null, "retryable": false, "photo": null },
  "upload": {
    "url": "https://campus-crush-media-production.s3.ap-south-1.amazonaws.com/",
    "fields": { "key": "uploads/<user>/<asset>/original", "Content-Type": "image/jpeg", "policy": "…", "x-amz-…": "…" },
    "expiresAt": "…"
  }
}
```

Send `multipart/form-data` to `url`: every field, then the file as `file`, last. The store refuses any other key, type or size, and refuses the form once it expires. It answers 204.

| Status | Code | When |
|---|---|---|
| 422 | `photo_too_large` | `bytes` over the limit (`fields.bytes`) |
| 422 | `validation_failed` | Another type, or `bytes` < 1 |
| 429 | `too_many_pending_uploads` | 12 uploads authorised and not yet completed |
| 429 | `rate_limited` | `MEDIA_UPLOAD_DAILY_LIMIT` reached (with `Retry-After`) |
| 503 | `media_storage_unavailable` | The store can't be reached |

### `POST /v1/media/{id}/complete` → 200 `MediaAssetOut`

The API checks that the object exists with exactly the declared size, then queues processing. The response normally has `status: "processing"`. Calling it again returns the current state, so it is safe to retry.

| Status | Code | When |
|---|---|---|
| 409 | `upload_not_received` | The object isn't there yet |
| 409 | `upload_expired` | Not there and the form has expired (the asset is deleted) |
| 422 | `upload_size_mismatch` | A different size arrived (the asset is rejected, the object deleted) |

### `GET /v1/media/{id}` → 200 `MediaAssetOut`

```json
{ "id": "…", "status": "ready", "failureCode": null, "retryable": false,
  "photo": { "id": "…", "url": "…signed…", "thumbnailUrl": "…signed…", "width": 960, "height": 1280 } }
```

| `status` | Meaning | `failureCode` |
|---|---|---|
| `pending_upload` | Authorised, not completed | — |
| `processing` | Queued or being processed | — |
| `ready` | Usable; `photo` is set | — |
| `rejected` | The photo can't be used; choose another | `unsupported_format`, `content_mismatch` (it isn't what it said), `unreadable`, `too_small` (under 240 px), `too_large` (over 60 MP), `not_allowed` (moderation), `upload_missing`, `size_mismatch` |
| `failed` | Our side failed after 4 tries; `retryable: true` | `processing_failed` |

### `POST /v1/media/{id}/retry` → 200 `MediaAssetOut`

This processes a `failed` photo again from its kept original. It returns **409 `media_not_retryable`** for any other status, and **409 `upload_again`** once the original is gone (after a day).

### `DELETE /v1/media/{id}` → 204

This deletes one of the student's photos from the database and the store. If the photo is on the profile, it is removed from the profile first. A finished profile keeps at least 2 photos: otherwise the result is **422 `photos_minimum`**.

## Profile photos

### `GET /v1/profile/me/photos` → 200

```json
{ "photos": [ { "id": "…", "url": "…", "thumbnailUrl": "…", "width": 960, "height": 1280 } ], "minimum": 2, "maximum": 6 }
```

This lists the profile's photos in order; the first is the main photo. It works during onboarding too, before the profile exists.

### `PUT /v1/profile/me/photos` → 200 (same body)

```json
{ "assetIds": ["<main>", "<second>", "…"] }
```

This sets the list and the order. It covers upload (add), replace, reorder and "make main". Photos that were on the profile and are left out are deleted.

| Status | Code | When |
|---|---|---|
| 422 | `validation_failed` | More than 6 ids, or malformed |
| 422 | `photos_duplicate` | An id twice |
| 422 | `photos_minimum` | Fewer than 2 on a finished profile |
| 422 | `photo_not_found` | Not the student's, or deleted |
| 422 | `photo_not_ready` | Still processing, rejected or failed |

## Changed endpoints

| Endpoint | Change |
|---|---|
| `POST /v1/profile/onboarding/complete` | 422 `profile_invalid` with `fields.photos` = "Add at least 2 photos." when the profile has fewer than 2 ready photos |
| `GET/PATCH /v1/profile/me`, `POST …/complete` | `OwnProfileResponse.photos: PhotoOut[]`; completeness counts photos |
| `GET /v1/profiles/{username}` | `PublicProfileResponse.photos: PhotoOut[]` (ready photos only) |

Generated types: `frontend/src/services/api/schema.gen.ts` (from `backend/openapi/openapi.json`, 25 paths).
