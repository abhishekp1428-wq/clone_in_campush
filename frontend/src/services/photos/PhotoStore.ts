/**
 * Where photos uploaded on this device are kept. Profiles store the short
 * reference `save` returns instead of the image itself; anything that shows a
 * photo passes its `src` through `resolve`.
 */
export interface PhotoStore {
  /** Keeps an image (a data URL) and returns its reference, or null when there's no room. */
  save(dataUrl: string): string | null;
  /** A displayable URL for `src`: references resolve, other URLs pass through, missing photos give undefined. */
  resolve(src: string): string | undefined;
  /** Deletes stored photos that nothing saved refers to any more. */
  prune(): void;
}
