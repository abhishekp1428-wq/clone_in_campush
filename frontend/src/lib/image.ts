// Turning a photo picked on this device into the file the app uploads:
// decoded (upright, per its EXIF orientation), scaled down and re-encoded as
// JPEG. Re-encoding also drops the original's metadata (location, camera) before
// anything leaves the phone. The server checks and re-encodes it again anyway.

import type { CropRect } from "./crop";
import { drawOverlays, type TextOverlay } from "./overlay";

/** Longest side of an uploaded photo, in px: the server keeps up to 1280. */
const MAX_EDGE = 2048;
const QUALITY = 0.88;
/** The largest file the app accepts from the device (the server's limit too). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** JPEG has no transparency: see-through images get the app's cream instead of black. */
const MATTE = "#faf7f2";

export type PhotoPrepFailure = "not-image" | "too-large" | "unreadable";

export class PhotoPrepError extends Error {
  readonly reason: PhotoPrepFailure;

  constructor(reason: PhotoPrepFailure) {
    super(`Photo could not be prepared: ${reason}`);
    this.name = "PhotoPrepError";
    this.reason = reason;
  }
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decode(file: Blob): Promise<Decoded> {
  try {
    // Decodes off the main thread where supported.
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  } catch {
    // Older engines, or a format createImageBitmap won't take: try an <img>.
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoPrepError("unreadable");
  }
  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    release: () => URL.revokeObjectURL(url),
  };
}

async function encode(
  image: Decoded,
  crop?: CropRect,
  overlays: readonly TextOverlay[] = [],
  maxEdge = MAX_EDGE,
  quality = QUALITY,
): Promise<Blob> {
  const area = crop ?? { x: 0, y: 0, width: image.width, height: image.height };
  const scale = Math.min(1, maxEdge / Math.max(area.width, area.height));
  const width = Math.max(1, Math.round(area.width * scale));
  const height = Math.max(1, Math.round(area.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoPrepError("unreadable");
  context.fillStyle = MATTE;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image.source, area.x, area.y, area.width, area.height, 0, 0, width, height);
  // Words the student wrote on the photo are burned in here, so what is
  // uploaded is one ordinary JPEG and the server stores nothing extra.
  drawOverlays(context, overlays, width, height);
  // toBlob encodes asynchronously, so a big photo doesn't freeze the screen.
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob || blob.type !== "image/jpeg") throw new PhotoPrepError("unreadable");
  return blob;
}

/** Part of an already prepared photo, as a new JPEG. */
export async function cropPhoto(
  photo: Blob,
  crop: CropRect,
  overlays: readonly TextOverlay[] = [],
): Promise<Blob> {
  const image = await decode(photo);
  try {
    return await encode(image, crop, overlays);
  } finally {
    image.release();
  }
}

/** A picked photo, ready to upload: a JPEG of at most MAX_EDGE px on its longest side. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new PhotoPrepError("not-image");
  if (file.size > MAX_FILE_BYTES) throw new PhotoPrepError("too-large");
  const image = await decode(file);
  try {
    return await encode(image);
  } finally {
    image.release();
  }
}

/** Longest side of a card photo: enough for its small print to be read. */
const CARD_EDGE = 1600;
/** A card photo travels inside one request, which the server caps at 1 MiB. */
export const CARD_MAX_BYTES = 680 * 1024;
const CARD_QUALITIES = [0.9, 0.82, 0.74, 0.66] as const;

/**
 * A photo of a college ID or library card, ready to send: a JPEG of at most
 * 1600 px on its longest side and small enough for one request. Sharper
 * qualities are tried first; only a busy photo needs a lower one.
 */
export async function prepareCardPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new PhotoPrepError("not-image");
  if (file.size > MAX_FILE_BYTES) throw new PhotoPrepError("too-large");
  const image = await decode(file);
  try {
    for (const quality of CARD_QUALITIES) {
      const blob = await encode(image, undefined, [], CARD_EDGE, quality);
      if (blob.size <= CARD_MAX_BYTES) return blob;
    }
    return await encode(image, undefined, [], 1200, 0.66);
  } finally {
    image.release();
  }
}

/** A blob as base64, without the `data:` prefix (how the API takes photos). */
export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let start = 0; start < bytes.length; start += chunk) {
    binary += String.fromCharCode(...bytes.subarray(start, start + chunk));
  }
  return btoa(binary);
}
