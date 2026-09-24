// Turning a photo picked on this device into one small enough to keep locally:
// decoded (upright, per its EXIF orientation), scaled down and re-encoded as JPEG.

/** Longest side of a stored photo, in px: sharp on a phone-sized card at 3x density. */
const MAX_EDGE = 1080;
const START_QUALITY = 0.82;
/** Stored photos are stepped down until their data URL is about this long. */
const TARGET_LENGTH = 350_000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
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

async function decode(file: File): Promise<Decoded> {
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

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new PhotoPrepError("unreadable"));
    reader.onerror = () => reject(new PhotoPrepError("unreadable"));
    reader.readAsDataURL(blob);
  });
}

async function encode(image: Decoded, maxEdge: number, quality: number): Promise<string> {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoPrepError("unreadable");
  context.fillStyle = MATTE;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image.source, 0, 0, width, height);
  // toBlob encodes asynchronously, so a big photo doesn't freeze the screen.
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob) throw new PhotoPrepError("unreadable");
  return readAsDataUrl(blob);
}

/** A picked photo, ready to store: a JPEG data URL of at most MAX_EDGE px. */
export async function preparePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new PhotoPrepError("not-image");
  if (file.size > MAX_FILE_BYTES) throw new PhotoPrepError("too-large");
  const image = await decode(file);
  try {
    let edge = MAX_EDGE;
    let quality = START_QUALITY;
    let dataUrl = await encode(image, edge, quality);
    // Very detailed photos can still be heavy; step down a little until they fit.
    for (let tries = 0; dataUrl.length > TARGET_LENGTH && tries < 3; tries++) {
      edge = Math.round(edge * 0.82);
      quality = Math.max(0.6, quality - 0.08);
      dataUrl = await encode(image, edge, quality);
    }
    return dataUrl;
  } finally {
    image.release();
  }
}
