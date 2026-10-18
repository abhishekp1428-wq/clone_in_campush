// The app's own self-hosted fonts (Inter, Fraunces), loaded before any frame
// is captured so no frame ever renders in a fallback face.
import { continueRender, delayRender, staticFile } from "remotion";

const LATIN =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT =
  "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF";

const FACES: readonly [string, string, FontFaceDescriptors][] = [
  ["Inter", "fonts/inter-latin.woff2", { weight: "400 700", style: "normal", unicodeRange: LATIN }],
  ["Inter", "fonts/inter-latin-ext.woff2", { weight: "400 700", style: "normal", unicodeRange: LATIN_EXT }],
  ["Fraunces", "fonts/fraunces-latin.woff2", { weight: "400 700", style: "normal", unicodeRange: LATIN }],
  ["Fraunces", "fonts/fraunces-latin-ext.woff2", { weight: "400 700", style: "normal", unicodeRange: LATIN_EXT }],
  ["Fraunces", "fonts/fraunces-italic-latin.woff2", { weight: "400 500", style: "italic", unicodeRange: LATIN }],
  ["Fraunces", "fonts/fraunces-italic-latin-ext.woff2", { weight: "400 500", style: "italic", unicodeRange: LATIN_EXT }],
];

let started = false;

export function loadFonts(): void {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("Loading Inter and Fraunces");
  Promise.all(
    FACES.map(([family, file, descriptors]) => {
      const face = new FontFace(family, `url(${staticFile(file)}) format('woff2')`, descriptors);
      document.fonts.add(face);
      return face.load();
    }),
  )
    .then(() => document.fonts.ready)
    .then(() => continueRender(handle))
    .catch((error: unknown) => {
      console.error(error);
      continueRender(handle);
    });
}
