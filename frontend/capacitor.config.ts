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
      "(see docs/production/DEPLOY_ORACLE.md, 'The Android app').",
  );
}
const site = new URL(serverUrl);

const config: CapacitorConfig = {
  appId: "com.campuscrush.app",
  appName: "Campus Crush",
  webDir: "native-shell",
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
      // The app pads itself with env(safe-area-inset-*). `native` makes the
      // WebView report those correctly: edge to edge on current WebViews, and
      // inset by Android itself on older ones where env() reads 0.
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
