# Phase 8 gate: media and photos

**Status: COMPLETE** (2026-09-25). The AWS side is manual work (MW-022 to MW-025, plus optional MW-026 and MW-027). Locally the same code runs against RustFS.

| Gate item | Evidence | Result |
|---|---|---|
| Photos are truly in production media infrastructure | Browser → presigned POST → object store → server processing → signed GET. No photo is kept in the browser: `LocalPhotoStore` was deleted and the old key is erased. The E2E milestone uploads real JPEGs and reloads them from the store | ✅ |
| Upload security | Server-built keys. A POST policy pinning key, type and exact size. Size re-checked on completion. Signature and decoder checks, pixel budget, metadata stripped, re-encoding, moderation. Private bucket with signed URLs. Ownership checks read as 404. Rate limits and caps ([SECURITY.md](SECURITY.md)) | ✅ |
| Failure and retry behaviour | Rejected (with reasons) vs failed (Retry from the kept original). Backoff, stale-job takeover, poison-job cut-off, deletion mid-job, sweep and purge retry. Covered by `test_processing.py`, the grid's Retry tile and `PhotoGrid.test.tsx` | ✅ |
| The brief's test list | Valid upload, oversized, invalid file, upload failure (store refuses or unreachable), processing failure, retry, delete, reorder, main-photo change, cross-user access, expired upload URL (store refuses; completion after the window), object ownership: all in [TESTING.md](TESTING.md) | ✅ |
| Rules from the frontend's truth | 2–6 photos (completion needs 2, a finished profile keeps 2, at most 6), JPG, PNG or WebP, 25 MB | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (136 files) | clean |
| pytest | **486 passed** (was 375) |
| Alembic (downgrade base → upgrade head in the suite; models = migrations) | clean |
| Smoke boot (real Uvicorn: start, readiness, the embedded worker starts, SIGINT → worker stops → shutdown complete) | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **62 passed** (was 51) |
| Playwright (Edge, hermetic, real stack including RustFS) | **16 passed** (was 15; new milestone `photos.spec.ts`) |
| OpenAPI export + generated types | regenerated (25 paths) |

## The 16 conditions

| # | Condition | Phase 8 |
|---|---|---|
| 1 | Backend | ✅ `media` module: storage, images, moderation, service, worker, router; `app.worker`; CLI |
| 2 | Database | ✅ Phase 2 tables + migration `3c7a9e2b5d14` (`purged_at`, sweep index) |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated types |
| 4 | Frontend | ✅ `HttpMediaService`, photo grid, onboarding, Edit profile, app state |
| 5 | Mock replaced | ✅ `LocalPhotoStore`, local `profilePhotos`, "Add a demo photo", the remote preview placeholder |
| 6 | Loading states | ✅ "Adding photo" tiles, onboarding load, Save/Continue held while photos upload |
| 7 | Empty states | ✅ an empty grid with Upload, and "Add at least 2 photos" / "Keep at least 2 photos" hints |
| 8 | Error states | ✅ reasons for refused photos, "Didn't finish" + Retry, connection and limit messages, a refused list reopening the photos question, 503 when the store is down |
| 9 | AuthN / AuthZ | ✅ a verified student on every endpoint; own media only (404 otherwise); trusted Origin |
| 10 | Validation | ✅ type, size, signature, decoding, dimensions, pixel budget, content type, ownership, list rules |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ all earlier suites; onboarding and auth E2E now use real photos |
| 14 | Docs | ✅ this folder, ENVIRONMENT.md, SECRETS.md, MW-022 to MW-027, the Privacy page |
| 15 | No TODO | ✅ (repository scan) |
| 16 | No fake-data fallback | ✅ no local or demo photo path remains for a student's own photos |

Also fixed in this phase: the backend CI job now starts Mailpit (the Phase 4 email transport tests need it) and the object store.
