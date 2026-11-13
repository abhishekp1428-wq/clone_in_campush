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
