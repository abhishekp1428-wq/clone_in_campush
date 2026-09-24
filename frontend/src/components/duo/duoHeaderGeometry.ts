// Shared geometry for the Duo home's header and connection hero. The Match
// Moment animates its two photos to exactly the hero's portraits before opening
// the Duo, so the handoff reads as one continuous motion.

/** Horizontal page padding of the Duo header (px). */
export const DUO_HEADER_PAD_X = 16;
/** Back button size (px). */
export const DUO_BACK_SIZE = 40;
/** Height of the header row (px), and the space under it. */
export const DUO_HEADER_ROW = 48;
export const DUO_HEADER_BOTTOM = 8;

/** The hero's portraits: diameter, the connection line between them, and the space above. */
export const HERO_AVATAR_SIZE = 76;
export const HERO_LINE = 58;
export const HERO_TOP = 14;

/**
 * Centre of hero portrait `index` (0 = partner, 1 = viewer), relative to the
 * Duo screen's top-left. `topPad` is the safe-area top inset; `width` the screen's.
 */
export function heroAvatarCenter(index: 0 | 1, topPad: number, width: number): { x: number; y: number } {
  const offset = (HERO_AVATAR_SIZE + HERO_LINE) / 2;
  return {
    x: width / 2 + (index === 0 ? -offset : offset),
    y: topPad + DUO_HEADER_ROW + DUO_HEADER_BOTTOM + HERO_TOP + HERO_AVATAR_SIZE / 2,
  };
}
