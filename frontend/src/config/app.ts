// Facts about the Android app that the website states.

/**
 * The SHA-256 fingerprint of the certificate every Campus Crush APK is signed
 * with. It belongs to the key in `frontend/android/keystore.properties` and
 * does not change between releases: Android refuses to install an update
 * signed with any other key, so this is what proves a file is ours. The
 * file's own checksum changes with every release, and is published beside the
 * download as `campus-crush.apk.sha256` (DEPLOY_ORACLE.md, "The Android app").
 */
export const APK_CERTIFICATE_SHA256 =
  "b7973da77d09c373d3ec76186800dba57fd9e0b071e0c9ebb9d75dbbb14ae5b1";

/** Where a new APK is published, on this site. */
export const APK_PATH = "/downloads/campus-crush.apk";

/**
 * The newest Android app published at `APK_PATH`, as `versionCode` in
 * android/app/build.gradle, and the name students see for it.
 *
 * This is what decides whether the app offers an update, so raise it ONLY once
 * the new APK is actually on the server. Raised early, every student is sent to
 * download the version they already have. `scripts/android.mjs` refuses to
 * build a release whose versionCode is below this, to stop the pair drifting.
 *
 * The web build can't read build.gradle — the server's clone of the repo has no
 * `android/` directory at all — so the number lives here as well.
 */
export const LATEST_APK_VERSION_CODE = 8;
export const LATEST_APK_VERSION_NAME = "1.7";

/**
 * From this version (1.8) on, the Android app can be brought back from a page in
 * the phone's browser: it accepts the `campuscrush://open` link
 * (android/app/src/main/AndroidManifest.xml). The payment page offers it as
 * "Open Campus Crush" only to these apps; an older one is switched back to by hand.
 */
export const FIRST_APK_OPENED_BY_LINK = 9;

/**
 * Up to and including this version, the app didn't say which version it was:
 * the `CampusCrush/<versionCode>` marker on the user agent starts with the next
 * one (capacitor.config.ts). So an installed app with no marker is this version
 * at the newest, and that is what it's taken to be.
 */
export const LAST_UNMARKED_APK_VERSION_CODE = 5;
