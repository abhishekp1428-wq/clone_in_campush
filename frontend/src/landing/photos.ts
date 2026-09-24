// The demo photos come from services that serve any size, and the app asks for
// big ones (900px faces, 820×1040 lifestyle shots). A visitor on a phone's
// mobile data only needs what's shown, so the landing page asks for one of two
// widths — and sticks to those two, so the same photo is fetched once however
// many places it appears.

const WIDTHS = { thumb: 240, card: 640 } as const;

export type PhotoSize = keyof typeof WIDTHS;

/** Faces up to this many CSS pixels across are thumbnails; bigger ones are cards. */
export const THUMB_MAX_PX = 80;

export function photoAt(src: string, size: PhotoSize): string;
export function photoAt(src: string | undefined, size: PhotoSize): string | undefined;
export function photoAt(src: string | undefined, size: PhotoSize): string | undefined {
  const width = WIDTHS[size];
  return src
    ?.replace(/i\.pravatar\.cc\/\d+/, `i.pravatar.cc/${width}`)
    .replace(
      /(picsum\.photos\/seed\/[^/]+)\/(\d+)\/(\d+)/,
      (_, base: string, w: string, h: string) => `${base}/${width}/${Math.round((width * Number(h)) / Number(w))}`,
    );
}
