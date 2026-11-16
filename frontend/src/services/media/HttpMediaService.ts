import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ProfilePhoto } from "@/types";
import { PhotoUploadError, type MediaService, type PhotoPurpose } from "./MediaService";

type Schemas = components["schemas"];
type UploadAuthorization = Schemas["UploadAuthorization"];
type MediaAsset = Schemas["MediaAssetOut"];
type PhotoDto = Schemas["PhotoOut"];
type ProfilePhotos = Schemas["ProfilePhotosResponse"];

/** How long a photo may take from upload to ready before the app stops waiting. */
const PROCESSING_LIMIT_MS = 90_000;
const FIRST_POLL_MS = 400;
const MAX_POLL_MS = 2_000;
const STORE_TIMEOUT_MS = 120_000;

const toPhoto = (dto: PhotoDto): ProfilePhoto => ({
  id: dto.id,
  url: dto.url,
  thumbnailUrl: dto.thumbnailUrl,
  width: dto.width,
  height: dto.height,
  // A video comes back in this same shape, and dropping these would leave
  // the caller holding a poster frame it thinks is a photo. Carried only
  // when there is a video, so a profile photo stays the shape it was.
  ...(dto.videoUrl ? { videoUrl: dto.videoUrl, durationMs: dto.durationMs ?? null } : {}),
});

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new PhotoUploadError("upload", "aborted"));
      },
      { once: true },
    );
  });

/**
 * Sends the file to object storage with the form the API signed. This is the
 * one request that doesn't go through the API client: it goes to the store,
 * whose policy accepts exactly this key, type and size, and carries no cookies.
 */
async function sendToStore(
  upload: UploadAuthorization["upload"],
  photo: Blob,
  signal?: AbortSignal,
): Promise<void> {
  const form = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
  form.append("file", photo); // the store reads fields up to the file, so it goes last
  // One signal for the timeout or the caller's cancel (no AbortSignal.any on older Safari).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STORE_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", forwardAbort, { once: true });
  let response: Response;
  try {
    response = await fetch(upload.url, {
      method: "POST",
      body: form,
      credentials: "omit",
      signal: controller.signal,
    });
  } catch {
    throw new PhotoUploadError("upload", signal?.aborted ? "aborted" : "network_error");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
  if (!response.ok) throw new PhotoUploadError("upload", `store_${response.status}`);
}

function outcome(asset: MediaAsset): ProfilePhoto | null {
  if (asset.status === "ready" && asset.photo) return toPhoto(asset.photo);
  if (asset.status === "rejected") {
    throw new PhotoUploadError("rejected", asset.failureCode ?? "rejected");
  }
  if (asset.status === "failed") {
    throw new PhotoUploadError("failed", asset.failureCode ?? "processing_failed", asset.id);
  }
  return null;
}

/** Waits for processing to finish (it usually takes a second or two). */
async function whenProcessed(assetId: string, signal?: AbortSignal): Promise<ProfilePhoto> {
  const deadline = Date.now() + PROCESSING_LIMIT_MS;
  let delay = FIRST_POLL_MS;
  while (Date.now() < deadline) {
    await sleep(delay, signal);
    const done = outcome(await api.get<MediaAsset>(`/v1/media/${assetId}`, { signal }));
    if (done) return done;
    delay = Math.min(MAX_POLL_MS, Math.round(delay * 1.5));
  }
  throw new PhotoUploadError("timeout", "processing_timeout", assetId);
}

export class HttpMediaService implements MediaService {
  async upload(
    photo: Blob,
    signal?: AbortSignal,
    purpose: PhotoPurpose = "profile_photo",
  ): Promise<ProfilePhoto> {
    let authorised: UploadAuthorization;
    try {
      authorised = await api.post<UploadAuthorization>(
        "/v1/media/uploads",
        // The server's default is a profile photo; only say otherwise.
        purpose === "profile_photo"
          ? { contentType: photo.type, bytes: photo.size }
          : { contentType: photo.type, bytes: photo.size, purpose },
        { signal },
      );
    } catch (error) {
      if (isApiError(error) && error.status === 429) {
        throw new PhotoUploadError("limit", error.code);
      }
      if (isApiError(error) && error.code === "photo_too_large") {
        throw new PhotoUploadError("rejected", "too_large");
      }
      throw error;
    }
    const assetId = authorised.asset.id;
    try {
      await sendToStore(authorised.upload, photo, signal);
    } catch (error) {
      void this.discard(assetId).catch(() => undefined);
      throw error;
    }
    // Completing twice is harmless, so a dropped response is simply retried.
    const completed = await api.post<MediaAsset>(`/v1/media/${assetId}/complete`, undefined, {
      signal,
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
    return outcome(completed) ?? whenProcessed(assetId, signal);
  }

  async retry(assetId: string, signal?: AbortSignal): Promise<ProfilePhoto> {
    try {
      const asset = await api.post<MediaAsset>(`/v1/media/${assetId}/retry`, undefined, { signal });
      return outcome(asset) ?? (await whenProcessed(assetId, signal));
    } catch (error) {
      // The original is only kept for a day: then the photo has to be chosen again.
      if (isApiError(error) && (error.code === "upload_again" || error.status === 404)) {
        throw new PhotoUploadError("rejected", "upload_again");
      }
      throw error;
    }
  }

  async discard(assetId: string): Promise<void> {
    try {
      await api.delete<undefined>(`/v1/media/${assetId}`);
    } catch (error) {
      if (!(isApiError(error) && error.status === 404)) throw error;
    }
  }

  async getProfilePhotos(): Promise<ProfilePhoto[]> {
    return (await api.get<ProfilePhotos>("/v1/profile/me/photos")).photos.map(toPhoto);
  }

  async setProfilePhotos(ids: readonly string[]): Promise<ProfilePhoto[]> {
    const saved = await api.put<ProfilePhotos>("/v1/profile/me/photos", { assetIds: ids });
    return saved.photos.map(toPhoto);
  }
}
