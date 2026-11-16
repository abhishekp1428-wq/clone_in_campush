/**
 * Words written on a photo, and how they are drawn onto it.
 *
 * The text is burned into the JPEG before it is uploaded, so the server stores
 * one photo and knows nothing about any of this: no new column, no new media
 * kind, nothing to moderate separately from the picture it is part of.
 *
 * Positions are fractions of the frame rather than pixels, because the student
 * places the text on a phone-sized preview and it is drawn again at full size.
 * A pixel offset would land somewhere else entirely.
 */

/** How the words are drawn. Two, because a third would be a theme, not a choice. */
export type OverlayStyle = "plain" | "highlight";

export interface TextOverlay {
  id: string;
  text: string;
  /** Centre of the text, as a fraction of the frame (0 = left/top, 1 = right/bottom). */
  x: number;
  y: number;
  /** Cap height as a fraction of the frame's height. */
  size: number;
  style: OverlayStyle;
}

/** Where a new piece of text lands: the middle, where the eye already is. */
export const NEW_OVERLAY = { x: 0.5, y: 0.5, size: 0.075, style: "plain" as OverlayStyle };

export const MAX_OVERLAY_CHARS = 120;
/** Enough to say something over a photo; past this it is a caption, not a title. */
export const MAX_OVERLAYS = 3;

const FONT = '700 {px}px ui-rounded, "Segoe UI", system-ui, sans-serif';
const PAD = 0.42; // of the font size, around highlighted text
const RADIUS = 0.34; // of the font size, on the highlight's corners

/** Keeps a placed overlay inside the frame, wherever the finger stopped. */
export function clampOverlay(overlay: TextOverlay): TextOverlay {
  return {
    ...overlay,
    x: Math.min(0.98, Math.max(0.02, overlay.x)),
    y: Math.min(0.98, Math.max(0.02, overlay.y)),
  };
}

/**
 * One word with no space in it, still wider than the frame, cut where it has
 * to be. Letters running off both edges of the photo are worse than a seam,
 * and nothing is ever dropped.
 */
function cut(context: CanvasRenderingContext2D, word: string, maxWidth: number): string[] {
  if (context.measureText(word).width <= maxWidth) return [word];
  const pieces: string[] = [];
  let piece = "";
  for (const letter of word) {
    if (piece && context.measureText(piece + letter).width > maxWidth) {
      pieces.push(piece);
      piece = letter;
    } else {
      piece += letter;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** The lines this text breaks into, so nothing runs off the photo. */
export function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      for (const piece of cut(context, word, maxWidth)) {
        const candidate = line ? `${line} ${piece}` : piece;
        if (line && context.measureText(candidate).width > maxWidth) {
          lines.push(line);
          line = piece;
        } else {
          line = candidate;
        }
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

/**
 * Draws every overlay onto a context already holding the photo.
 *
 * Used for the real encode and for the on-screen preview, so what the student
 * places is what gets uploaded rather than two drawings that resemble each
 * other.
 */
export function drawOverlays(
  context: CanvasRenderingContext2D,
  overlays: readonly TextOverlay[],
  width: number,
  height: number,
): void {
  for (const overlay of overlays) {
    const text = overlay.text.trim();
    if (!text) continue;
    const fontSize = Math.max(10, overlay.size * height);
    context.font = FONT.replace("{px}", String(Math.round(fontSize)));
    context.textAlign = "center";
    context.textBaseline = "middle";

    const lines = wrap(context, text, width * 0.86);
    const lineHeight = fontSize * 1.18;
    const top = overlay.y * height - ((lines.length - 1) * lineHeight) / 2;

    lines.forEach((line, index) => {
      const y = top + index * lineHeight;
      const x = overlay.x * width;
      if (overlay.style === "highlight") {
        const textWidth = context.measureText(line).width;
        const padding = fontSize * PAD;
        context.fillStyle = "rgba(255, 255, 255, 0.92)";
        roundedRect(
          context,
          x - textWidth / 2 - padding,
          y - lineHeight / 2 - padding * 0.25,
          textWidth + padding * 2,
          lineHeight + padding * 0.5,
          fontSize * RADIUS,
        );
        context.fill();
        context.fillStyle = "#21081c";
        context.fillText(line, x, y);
      } else {
        // A shadow rather than an outline: white words land on light photos
        // as often as dark ones, and an outline on a pale sky looks like a
        // mistake where a shadow just reads as depth.
        context.shadowColor = "rgba(0, 0, 0, 0.55)";
        context.shadowBlur = fontSize * 0.28;
        context.shadowOffsetY = fontSize * 0.04;
        context.fillStyle = "#ffffff";
        context.fillText(line, x, y);
        context.shadowColor = "transparent";
        context.shadowBlur = 0;
        context.shadowOffsetY = 0;
      }
    });
  }
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}
