import type { ProfilePhoto } from "@/types";

/**
 * Why a photo couldn't be added:
 * - `rejected`: the photo itself can't be used (`code` says why); pick another.
 * - `failed`: processing didn't finish on our side; `retry` it (no new upload).
 * - `upload`: it didn't reach the store (offline, dropped connection).
 * - `limit`: too many uploads for now (`retryAfter` seconds).
 * - `timeout`: processing is taking unusually long.
 */
export type PhotoUploadFailure = "rejected" | "failed" | "upload" | "limit" | "timeout";

/** What a photo is for. A Campus post's photo never goes on a profile, and back. */
export type PhotoPurpose = "profile_photo" | "campus_post" | "id_card";

export class PhotoUploadError extends Error {
  readonly reason: PhotoUploadFailure;
  /** The server's reason for `rejected`/`failed` (e.g. "not_allowed", "too_small"). */
  readonly code: string;
  /** Set for `failed`: the photo to retry. */
  readonly assetId: string | undefined;

  constructor(reason: PhotoUploadFailure, code: string = reason, assetId?: string) {
    super(`Photo upload ${reason}: ${code}`);
    this.name = "PhotoUploadError";
    this.reason = reason;
    this.code = code;
    this.assetId = assetId;
  }
}

/**
 * The student's photos, on the server. Uploads go straight from the browser
 * to object storage with a one-time form the API signs; the API then checks,
 * re-encodes and moderates each photo before it can go on a profile.
 */
export interface MediaService {
  /** Uploads one prepared photo and waits until it is processed. Rejects with PhotoUploadError. */
  upload(photo: Blob, signal?: AbortSignal, purpose?: PhotoPurpose): Promise<ProfilePhoto>;
  /** Processes a `failed` photo again and waits for it. */
  retry(assetId: string, signal?: AbortSignal): Promise<ProfilePhoto>;
  /** Deletes a photo that never made it onto the profile. */
  discard(assetId: string): Promise<void>;
  /** The profile's photos in order; the first is the main photo. */
  getProfilePhotos(): Promise<ProfilePhoto[]>;
  /** Sets the profile's photos and their order. Photos left out are deleted. */
  setProfilePhotos(ids: readonly string[]): Promise<ProfilePhoto[]>;
}
