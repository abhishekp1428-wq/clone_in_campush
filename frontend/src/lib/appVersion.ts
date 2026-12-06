import {
  APK_PATH,
  FIRST_APK_OPENED_BY_LINK,
  LAST_UNMARKED_APK_VERSION_CODE,
  LATEST_APK_VERSION_CODE,
} from "@/config/app";
import { isNativeApp, whichDevice } from "./platform";

/**
 * Which Android app is running, and whether a newer one is waiting.
 *
 * The app is a window onto this site, so a deploy reaches every phone the next
 * time it opens — no APK, no install. The shell itself only has to change when
 * something native does: a permission, a plugin, the site it opens. That is
 * rare, which is exactly the problem: nobody thinks to check, and without a
 * Play Store listing nothing tells them.
 *
 * The shell says which version it is by adding `CampusCrush/<versionCode>` to
 * the WebView's user agent (capacitor.config.ts). That costs no plugin and no
 * native code, and the site can read it like any other browser detail.
 */

const MARKER = /CampusCrush\/(\d+)/;

/**
 * The `versionCode` of the installed app, or null in any browser — including
 * the web app on a home screen, which updates itself and has nothing to install.
 */
export function installedAppVersion(): number | null {
  if (!isNativeApp()) return null;
  // iOS shares the native marker but has no APK update flow.
  if (whichDevice() !== "android") return null;
  const marked = MARKER.exec(navigator.userAgent);
  // No marker: an app from before the marker existed, so at newest that one.
  if (!marked) return LAST_UNMARKED_APK_VERSION_CODE;
  const version = Number(marked[1]);
  return Number.isSafeInteger(version) && version > 0 ? version : LAST_UNMARKED_APK_VERSION_CODE;
}

/** Whether the app running this page has been overtaken by a published one. */
export function appUpdateWaiting(): boolean {
  const installed = installedAppVersion();
  return installed !== null && installed < LATEST_APK_VERSION_CODE;
}

/**
 * Whether a page in the phone's browser can bring this app back to the front
 * (FIRST_APK_OPENED_BY_LINK). Only the Android app: a browser has no app to
 * go back to, and the iOS app never sends anyone to the payment page.
 */
export function opensFromBrowser(): boolean {
  const installed = installedAppVersion();
  return installed !== null && installed >= FIRST_APK_OPENED_BY_LINK;
}

/**
 * Hands the download to the phone's browser instead of the WebView, which has
 * no download manager and would do nothing at all with an APK.
 *
 * `intent://` is the form Android reads as "open this with whatever handles
 * it", and the shell already forwards those to the system — it was taught to
 * for UPI apps during payments, so this works on apps already installed, with
 * no new APK needed to start offering updates. The browser downloads the file
 * and Android offers to install it over the top; same signing key, so nothing
 * is lost and nobody is signed out.
 */
export function downloadLatestApp(): void {
  // Keep this action platform-gated as well as the update bar that calls it.
  if (installedAppVersion() === null) return;
  const url = `intent://${window.location.host}${APK_PATH}#Intent;scheme=https;action=android.intent.action.VIEW;end`;
  window.location.href = url;
}
