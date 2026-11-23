# 12 · Photo, Media and Storage Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).
> Code traced: `services/photos/*`, `lib/image.ts`, `components/onboarding/PhotoGrid.tsx`, `pages/EditProfile.tsx`, `hooks/useImageFallback.ts`, `components/ui/Photo.tsx`, `components/ui/SafeImage.tsx`, `data/demoPhotos.ts`, `main.tsx`.

## 1. Current photo architecture (CURRENT, VERIFIED)

```mermaid
flowchart LR
  F["File picker (image/*)"] --> P["lib/image.ts preparePhoto()<br/>≤25 MB, decode (EXIF-upright),<br/>≤1080 px edge, JPEG 0.82 → steps down to ~350 KB"]
  P --> S["LocalPhotoStore.save(dataUrl)<br/>id = Date.now + Math.random"]
  S --> LS[("localStorage<br/>campus_crush_photos_v1<br/>{id: data URL}")]
  S --> R["profile.photos[] holds 'local-photo:ID' references"]
  R --> U["useImageFallback / Photo / SafeImage<br/>resolve() → data URL or remote URL"]
  D["'Add a demo photo'<br/>data/demoPhotos.ts pools"] --> R2["profile.photos[] holds a pravatar/picsum URL"]
  R2 --> U
  M["main.tsx: photoStore.prune()"] --> LS
```

| Topic | CURRENT | Evidence | Label |
|---|---|---|---|
| `PhotoStore` interface | **sync** `save(dataUrl): string\|null`, `resolve(src)`, `prune()` | `services/photos/PhotoStore.ts` | VERIFIED |
| `LocalPhotoStore` | Map of id → data URL persisted to `campus_crush_photos_v1`; accepts only `data:image/` values; `save` returns `null` when storage is full | `LocalPhotoStore.ts:28-61` | VERIFIED |
| Image utilities | `preparePhoto`: rejects non-images (`not-image`) and files > 25 MB (`too-large`); `createImageBitmap` with EXIF orientation (or `<img>` fallback); canvas scale to ≤ 1080 px; JPEG at 0.82, stepping to ≥ 0.6 and 82 % size until the data URL is ≤ ~350,000 characters (max 3 tries); cream matte for transparency | `lib/image.ts:5-114` | VERIFIED |
| Metadata | Re-encoding through a canvas **drops EXIF (incl. GPS)** | `lib/image.ts:74-93` | VERIFIED (by code) |
| Upload components | `PhotoGrid` (upload, reorder, remove, "Add a demo photo", batch limit messages); Edit profile reuses it | `PhotoGrid.tsx:24-26,42-80,207-211` | VERIFIED |
| Ordering / main photo | Array order; the first photo is the main photo | `types/user.ts:42` | VERIFIED |
| Deletion | Removed from the profile array; orphaned data URLs pruned at startup (`prune` scans every storage key for references) | `LocalPhotoStore.ts:68-83`; `main.tsx:3` | VERIFIED |
| Browser storage | localStorage (typically ~5 MB per origin, so 6 photos at ~350 KB fit only a few times over; "no room left on this device" error exists) | `PhotoGrid.tsx:26` | VERIFIED / INFERRED (quota) |
| Image URLs | Mixed: `local-photo:<id>` refs, pravatar/picsum URLs, inline SVG fallback | `data/demoPhotos.ts` | VERIFIED |
| Fallback | Failed loads show a local SVG placeholder | `useImageFallback.ts`, `demoPhotos.ts:47-61` | VERIFIED |
| Bundled profiles | 14 × pravatar faces + picsum lifestyle photos | `data/profiles.ts` | VERIFIED |
| Everything dependent on browser storage | Uploaded photos (`campus_crush_photos_v1`), photo references inside profiles and accounts | — | VERIFIED |

## 2. Production requirements (TARGET)

| Requirement | Current source | Expected production source | Notes |
|---|---|---|---|
| **Upload flow** | Local canvas → localStorage | Client prepares (keep `lib/image.ts` compression) → `POST /v1/media/uploads` → **S3 presigned POST** (conditions: `content-length-range`, `Content-Type` in {jpeg, png, webp, heic?}, key prefix `uploads/{userId}/{uploadId}`) → `POST …/complete` | Single-use upload ids; 15-minute expiry; max N pending uploads per user |
| **Processing** | none | Async worker (BullMQ/SQS): verify magic bytes, decode, **strip all metadata**, re-encode, generate variants (e.g. 320, 640, 1080 px; WebP/JPEG), compute a perceptual hash (duplicate/abuse detection), record width/height | Never serve the original upload |
| **Moderation** | none | Automated labels (e.g. Rekognition `DetectModerationLabels`, UNKNOWN thresholds) → approve / reject / human review; a profile photo is visible to others only when `approved` | Appeals via support; audit decisions |
| **Face presence / catfishing** | "Add a demo photo" allows stranger faces (M-16) | Remove demo photos. Optional product decision: require ≥ 1 photo with a detected face, and/or compare with the liveness reference (biometric processing, needs consent) | UNKNOWN (decision) |
| **Thumbnails** | none (the card uses the full data URL) | Variants per display size (card, detail, avatar, rail); `srcset` | `landing/photos.ts` already sizes remote demo photos, a pattern to reuse |
| **CDN** | none | CloudFront with Origin Access Control to a private bucket; long cache on immutable variant keys; HTTPS only | — |
| **Access control** | n/a | Public-on-campus photos: unguessable immutable keys (UUID) or **signed URLs/cookies** if photos must not be shareable outside the app (decision); pending/rejected objects never public | Trade-off: signed URLs add complexity and cache misses |
| **Security** | Client MIME check only | Presigned conditions, server sniffing, size limits, rate limits, per-user storage quotas, virus/malware scanning (optional for images), EXIF strip, no SVG | See [11](11_SECURITY_AUDIT.md) S-15 |
| **Deletion / retention** | prune locally | Delete object + variants on removal; lifecycle rules for abandoned uploads (e.g. 24 h); purge on account deletion | DPDP erasure |
| **Ordering** | array order | `ProfilePhoto(position)` with unique `(profileId, position)`; `PUT /v1/me/profile/photos` atomically | 2–6 rule server-side |
| **Liveness artefacts** | none | If `OutputConfig` stores audit images: separate bucket, KMS, short lifecycle, admin-only | Biometric data |
| **Marketing imagery** (landing, welcome) | pravatar/picsum | Owned, licensed or consented photography in the static bundle | Not user media |

## 3. Media pipeline (PROPOSED)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as API (media module)
    participant S3 as S3 (private bucket)
    participant Q as Queue (BullMQ / SQS)
    participant W as Media worker
    participant MOD as Moderation (e.g. Rekognition)
    participant CDN as CloudFront (OAC)
    B->>B: preparePhoto(file) (existing lib/image.ts)
    B->>API: POST /v1/media/uploads {contentType, size}
    API-->>B: {uploadId, url, fields} (presigned POST, 15 min)
    B->>S3: POST object (policy-enforced size/type)
    B->>API: POST /v1/media/uploads/{uploadId}/complete
    API->>Q: enqueue process(mediaId)
    API-->>B: 202 {mediaId, status: processing}
    Q->>W: process
    W->>S3: read original → validate, strip metadata, resize, write variants
    W->>MOD: moderation labels
    alt approved
        W->>API: MediaAsset.status = approved
        API-->>B: socket notification:new / photo:approved
    else rejected
        W->>API: MediaAsset.status = rejected (reason code)
    end
    B->>CDN: GET variant (approved only)
```

## 4. Media-related interface changes

`PhotoStore` (sync) becomes an async `MediaService` ([05](05_SERVICE_ADAPTER_AUDIT.md) #7):
- `resolve()` becomes a pure URL builder over CDN variant keys;
- `prune()` is deleted (server lifecycle);
- `PhotoGrid` gains `processing`, `rejected` and `upload failed / retry` states, which it doesn't have today.
