// Remote demo photos used by the prototype in place of real uploads.
// Every <img> that shows one of these renders through SafeImage, which swaps in
// FALLBACK_PHOTO when the remote host can't be reached.

const pravatar = (image: number) => `https://i.pravatar.cc/900?img=${image}`;
const picsum = (seed: string, width: number, height: number) =>
  `https://picsum.photos/seed/${seed}/${width}/${height}`;

/** A face photo for mock profiles. */
export const facePhoto = (image: number) => pravatar(image);
/** A lifestyle photo for mock profiles. */
export const lifestylePhoto = (seed: string) => picsum(`lumi-${seed}`, 820, 1040);

// Faces here are never a bundled student's own face (see data/profiles.ts), so
// nobody who adds a demo photo ends up wearing someone else's.

/** Photos the onboarding "Add" button picks from, in order. */
export const DEMO_PHOTO_POOL = [
  pravatar(68),
  pravatar(36),
  pravatar(57),
  pravatar(56),
  picsum("campus-me-a", 820, 1040),
  picsum("campus-me-b", 820, 1040),
  picsum("campus-me-c", 820, 1040),
  picsum("campus-me-d", 820, 1040),
] as const;

/** Once the pool is used up, onboarding adds a freshly seeded photo. */
export const generatedDemoPhoto = () =>
  picsum(`me-${Date.now()}`, 820, 1040);

/** Photos Edit profile's "Add" button cycles through. */
export const PROFILE_PHOTO_CHOICES = [
  pravatar(68),
  pravatar(36),
  picsum("lumi-me-a", 820, 1040),
  picsum("lumi-me-b", 820, 1040),
  picsum("lumi-me-c", 820, 1040),
  picsum("lumi-me-d", 820, 1040),
] as const;

/** Shown by the profile preview before any photo has been added. */
export const PREVIEW_PLACEHOLDER_PHOTO = picsum("profile-preview", 820, 1040);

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
