// Remote demo photos for the bundled sample profiles (Discover until Phase 9,
// and the landing page). A student's own photos are always their uploads.
// Every <img> that shows one of these renders through SafeImage, which swaps in
// FALLBACK_PHOTO when the remote host can't be reached.

const pravatar = (image: number) => `https://i.pravatar.cc/900?img=${image}`;
const picsum = (seed: string, width: number, height: number) =>
  `https://picsum.photos/seed/${seed}/${width}/${height}`;

/** A face photo for mock profiles. */
export const facePhoto = (image: number) => pravatar(image);
/** A lifestyle photo for mock profiles. */
export const lifestylePhoto = (seed: string) => picsum(`lumi-${seed}`, 820, 1040);


/**
 * Local stand-in for any photo that fails to load (offline, blocked host,
 * bad URL): a soft neutral card, so layouts never show a broken-image icon.
 */
export const FALLBACK_PHOTO =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#EFE6EC"/><stop offset="1" stop-color="#DCCFD8"/>` +
      `</linearGradient></defs>` +
      `<rect width="400" height="500" fill="url(#g)"/>` +
      `<circle cx="200" cy="205" r="62" fill="#C9B6C3"/>` +
      `<path d="M92 420c14-66 60-104 108-104s94 38 108 104z" fill="#C9B6C3"/>` +
      `</svg>`,
  );
