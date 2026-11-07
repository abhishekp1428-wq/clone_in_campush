/**
 * Local stand-in for any photo that fails to load (offline, blocked host, bad
 * URL): a soft neutral card, so layouts never show a broken-image icon.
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
