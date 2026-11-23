// Shared geometry for the Duo home's header and masthead. The Match Moment
// moves its two photos to exactly where the masthead's passport photos sit
// before opening the Duo, so the hand-off reads as one continuous motion.

/** Horizontal page padding of the Duo header (px). */
export const DUO_HEADER_PAD_X = 16;
/** Back button size (px): a full 44px target. */
export const DUO_BACK_SIZE = 44;
/** Height of the header row (px), and the space under it. */
export const DUO_HEADER_ROW = 48;
export const DUO_HEADER_BOTTOM = 8;

/** The masthead: space above the name, its side padding, and the gap before the photos (px). */
export const MAST_TOP = 14;
export const MAST_PAD_X = 20;
export const MAST_ROW_TOP = 22;
/** Shrikhand's average advance as a share of its size, a little generous so a fit never overflows. */
const DISPLAY_ADVANCE = 0.7;

/**
 * The masthead name's size: clamp(2.4rem, 13vw, 3.1rem), but small enough that
 * its longest word fits the masthead (100cqw) instead of breaking inside it.
 * `fit` shrinks it further, by what the name's words measured as drawn:
 * Android's text size grows the font after this fit (MastName). Never below
 * 1.25rem, as Shrikhand stays above about 1.2rem; a word longer than that can
 * hold is cut short with an ellipsis rather than broken.
 */
export function mastNameSize(name: string, fit = 1): string {
  const longest = Math.max(1, ...name.trim().split(/\s+/).map((word) => [...word].length));
  const size = `min(clamp(2.4rem, 13vw, 3.1rem), calc(100cqw / ${(longest * DISPLAY_ADVANCE).toFixed(2)}))`;
  return fit < 1 ? `max(1.25rem, calc(${size} * ${fit.toFixed(3)}))` : `max(1.25rem, ${size})`;
}

/** The widest the Duo home's column gets (Tailwind's max-w-md, px). */
const COLUMN_MAX = 448;

/** A passport photo in the masthead: its box inside the photos block, and its tilt. */
export interface PassportPhoto {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Degrees. */
  rotate: number;
}

/** The partner's photo first (in front), then the viewer's, tucked behind it. */
export const PASSPORTS: readonly [PassportPhoto, PassportPhoto] = [
  { left: 0, top: 4, width: 92, height: 118, rotate: -5 },
  { left: 58, top: 14, width: 76, height: 98, rotate: 6 },
];

/**
 * Centre of passport photo `index` (0 = partner, 1 = viewer), relative to the
 * Duo screen's top-left. `topPad` is the safe-area top inset, `width` the
 * screen's, and `titleHeight` the height of the masthead's name and the line
 * under it (a long name wraps, so the caller measures it).
 */
export function passportCentre(
  index: 0 | 1,
  topPad: number,
  width: number,
  titleHeight: number,
): { x: number; y: number } {
  const photo = PASSPORTS[index];
  const column = Math.max(0, (width - COLUMN_MAX) / 2);
  return {
    x: column + MAST_PAD_X + photo.left + photo.width / 2,
    y:
      topPad +
      DUO_HEADER_ROW +
      DUO_HEADER_BOTTOM +
      MAST_TOP +
      titleHeight +
      MAST_ROW_TOP +
      photo.top +
      photo.height / 2,
  };
}
