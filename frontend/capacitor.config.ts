import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The Android app is a window onto the deployed site, not a second copy of it.
 *
 * It loads `CAP_SERVER_URL` — the same origin Caddy serves the web app and the
 * API from — so the session cookie is first-party exactly as it is in a
 * browser, and every change to the site reaches the app without anyone
 * installing a new APK. Bundling the web build instead would run the app from
 * `https://localhost`: a different origin from the API, which makes the session
 * a third-party cookie that Android's WebView refuses by default.
 *
 * What the APK does carry is `native-shell/`, a single page shown when the site
 * can't be reached (no signal, server down). `scripts/android.mjs` writes it with
 * the same URL, so its "Try again" knows where to go.
 *
 *   CAP_SERVER_URL=https://campuscrush.cc node scripts/android.mjs build release
 */
const serverUrl = process.env.CAP_SERVER_URL;
if (!serverUrl) {
  throw new Error(
    "Set CAP_SERVER_URL to the site the app opens, e.g. https://campuscrush.cc " +
      "(see docs/04-operations/DEPLOY_ORACLE.md, 'The Android app').",
  );
}
const site = new URL(serverUrl);

/**
 * Which app this is, read from the one place Android already keeps it so the
 * two can never disagree.
 *
 * The site adds nothing to an APK, so an old shell is invisible from the
 * inside: without a Play Store listing, nothing tells a student that the window
 * they're looking through has been left behind. Putting the version on the user
 * agent lets the site see it the way it sees any other browser detail — no
 * plugin, no native code, nothing to keep in sync at runtime
 * (src/lib/appVersion.ts).
 */
function versionCode(): number {
  // From the working directory, which is always this file's: the Capacitor CLI
  // only looks for its config there. Never import.meta.url: the CLI compiles
  // this file to CommonJS, where import.meta is a syntax error, so Node
  // (22.12 and newer) retries it as an ES module, which then fails on the
  // compiled `exports` ("exports is not defined in ES module scope").
  const gradle = resolve("android", "app", "build.gradle");
  const found = /versionCode\s+(\d+)/.exec(readFileSync(gradle, "utf8"));
  if (!found) throw new Error(`No versionCode in ${gradle}`);
  return Number(found[1]);
}

const config: CapacitorConfig = {
  appId: "com.campuscrush.app",
  appName: "Campus Crush",
  webDir: "native-shell",
  // Appended, not replaced: the WebView's own user agent still identifies the
  // browser, which the site needs for everything else it decides.
  appendUserAgent: `CampusCrush/${versionCode()}`,
  server: {
    url: site.origin,
    // Plain http only for a debug build against this computer, reached through
    // `adb reverse`; a release build refuses cleartext (android/app/build.gradle).
    cleartext: site.protocol === "http:",
    errorPath: "index.html",
    // Sites that open inside the app rather than in Chrome. In the app, Checkout
    // runs in redirect mode (src/hooks/usePlanPurchase.ts): the payment's first
    // step leaves the site for Razorpay, and this keeps it here. The bank pages
    // after that are on any domain, so MainActivity keeps those in until the
    // payment comes back to /v1/payments/callback.
    allowNavigation: ["*.razorpay.com"],
  },
  android: {
    // The site needs Chrome 111 or newer (Vite's default build target). Below
    // that the app would load to a blank page, so Capacitor shows the shell's
    // page instead, which tells the student to update Android System WebView.
    minWebViewVersion: 111,
  },
  plugins: {
    SystemBars: {
      // MainActivity keeps the page clear of the status bar, the camera
      // cutout and the gesture bar, from Android's own measurements. Edge to
      // edge with env(safe-area-inset-*) put the page under the clock on
      // phones whose WebView reports a smaller inset than the bar really is.
      insetsHandling: "disable",
      initialViewportFitValueHint: "cover",
      // The app is always on the dark board, whatever the phone's own theme:
      // light clock and icons. The default follows the phone's theme, which
      // put dark icons on the dark board.
      style: "DARK",
    },
  },
};

export default config;
