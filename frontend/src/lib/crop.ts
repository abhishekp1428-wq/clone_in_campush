// The maths of framing a photo for a Campus post: the photo moves and scales
// behind a fixed frame, and what's in the frame is what gets uploaded.

/** Every Campus post is shown at this shape (width / height). */
export const POST_RATIO = 4 / 5;

const MAX_ZOOM = 4;
/** The server refuses a photo with a side under this (media/images.py). */
const MIN_SIDE = 240;

export interface Size {
  width: number;
  height: number;
}

/** How the photo sits behind the frame: `x` and `y` are its offset from centre, in frame px. */
export interface CropView {
  zoom: number;
  x: number;
  y: number;
}

/** A part of the photo, in the photo's own pixels. */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The scale at which the photo just covers the frame. */
export function coverScale(image: Size, frame: Size): number {
  return Math.max(frame.width / image.width, frame.height / image.height);
}

/** As far in as a photo can go and still be big enough for the server to take it. */
export function maxZoom(image: Size, frame: Size): number {
  const shortest = Math.min(frame.width, frame.height) / coverScale(image, frame);
  return clamp(shortest / MIN_SIDE, 1, MAX_ZOOM);
}

/** `view` brought back to where the photo still fills the frame, with no gaps. */
export function clampView(view: CropView, image: Size, frame: Size): CropView {
  const zoom = clamp(view.zoom, 1, maxZoom(image, frame));
  const scale = coverScale(image, frame) * zoom;
  const spareX = Math.max(0, (image.width * scale - frame.width) / 2);
  const spareY = Math.max(0, (image.height * scale - frame.height) / 2);
  return { zoom, x: clamp(view.x, -spareX, spareX), y: clamp(view.y, -spareY, spareY) };
}

/** The part of the photo the frame is showing. */
export function cropRect(view: CropView, image: Size, frame: Size): CropRect {
  const scale = coverScale(image, frame) * view.zoom;
  const width = Math.min(image.width, frame.width / scale);
  const height = Math.min(image.height, frame.height / scale);
  const x = image.width / 2 - view.x / scale - width / 2;
  const y = image.height / 2 - view.y / scale - height / 2;
  return {
    x: Math.round(clamp(x, 0, image.width - width)),
    y: Math.round(clamp(y, 0, image.height - height)),
    width: Math.round(width),
    height: Math.round(height),
  };
}
